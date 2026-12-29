import { describe, expect, it } from "vitest";
import {
  applySignaturePresetMode,
  buildDefaultFacilitatorDokumenConfig,
  normalizeWhatsappInput,
  renderPaktaIntegritasHtml,
  renderSpkDocumentHtml,
  resolveSignaturePresetMode,
  validatePublicFacilitatorInput,
  type FacilitatorProfileForDoc,
} from "../lib/snt-fasilitator-dokumen";

const SAMPLE_FASILITATOR: FacilitatorProfileForDoc = {
  id: "cmtest123456abcd",
  namaLengkap: "Rocky Smart Lumowa, S.Pd., M.Pd.",
  nik: "7106051203880001",
  npwp: "7106051203880001",
  alamat: "Jl. Raya Airmadidi No. 12, Minahasa Utara",
  email: "rocky@example.com",
  kontak: "6281234567890",
  bankName: "Bank SulutGo",
  bankAccount: "01102030100886",
  namaRekening: "Rocky Smart Lumowa",
  lokasiSNT: "Sulawesi Utara - Kab. Minahasa Utara",
  jenisTugas: "KEDUANYA",
  ktpUrl: "https://example.com/ktp.jpg",
  pasFotoUrl: "https://example.com/foto.jpg",
  ttdUrl: "/signatures/ttd-fasil.png",
};

describe("Pendataan Fasilitator validation and SPK/Pakta documents", () => {
  it("normalizes Indonesian WhatsApp numbers consistently", () => {
    expect(normalizeWhatsappInput("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWhatsappInput("81234567890")).toBe("6281234567890");
    expect(normalizeWhatsappInput("+62 812 3456 7890")).toBe("6281234567890");
  });

  it("validates complete public facilitator payload and falls back NPWP to NIK", () => {
    const res = validatePublicFacilitatorInput({
      namaLengkap: "Rando, S.Kom., M.Eng.",
      nik: "7471-1026-0795-0001",
      npwp: "",
      alamat: "Jl. Sultan Hasanuddin No. 45, Baubau",
      email: "RandoAgo@Example.COM",
      kontak: "085255173534",
      bankName: "BNI",
      bankAccount: "1937-420-366",
      namaRekening: "Rando",
      ktpUrl: "pending",
      pasFotoUrl: "pending",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.nik).toBe("7471102607950001");
      expect(res.data.npwp).toBe("7471102607950001");
      expect(res.data.email).toBe("randoago@example.com");
      expect(res.data.kontak).toBe("6285255173534");
      expect(res.data.bankAccount).toBe("1937420366");
    }
  });

  it("rejects invalid NIK or missing required uploads", () => {
    const badNik = validatePublicFacilitatorInput({
      namaLengkap: "Ahmad",
      nik: "12345",
      npwp: "",
      alamat: "Jl. Pendidikan No. 1, Jambi",
      email: "ahmad@example.com",
      kontak: "081234567890",
      bankName: "BRI",
      bankAccount: "12345678",
      namaRekening: "Ahmad",
      ktpUrl: "ok",
      pasFotoUrl: "ok",
    });
    expect(badNik.ok).toBe(false);

    const missingFoto = validatePublicFacilitatorInput({
      namaLengkap: "Ahmad",
      nik: "1507011203900001",
      npwp: "",
      alamat: "Jl. Pendidikan No. 1, Jambi",
      email: "ahmad@example.com",
      kontak: "081234567890",
      bankName: "BRI",
      bankAccount: "12345678",
      namaRekening: "Ahmad",
      ktpUrl: "ok",
      pasFotoUrl: "",
    });
    expect(missingFoto.ok).toBe(false);
  });

  it("renders official SPK and Pakta Integritas HTML containing core facilitator data", () => {
    const config = buildDefaultFacilitatorDokumenConfig(SAMPLE_FASILITATOR);
    config.desa = "Desa Sukur";
    config.kecamatan = "Airmadidi";
    config.paktaLokasiPenempatan = "SNT 4, Desa Sukur, Kec. Airmadidi";

    const spkHtml = renderSpkDocumentHtml(SAMPLE_FASILITATOR, config);
    expect(spkHtml).toContain("SURAT PERINTAH KERJA");
    expect(spkHtml).toContain("PT JULLY TJINDRAWAN ROBOTIK");
    expect(spkHtml).toContain("Rocky Smart Lumowa, S.Pd., M.Pd.");
    expect(spkHtml).toContain("7106051203880001");
    expect(spkHtml).toContain("SNT 4 Kabupaten Minahasa Utara, Sulawesi Utara");
    expect(spkHtml).toContain("Rp5.825.000 (lima juta delapan ratus dua puluh lima ribu rupiah)");
    expect(spkHtml).toContain("Rp2.000.000 (dua juta rupiah)");
    expect(spkHtml).toContain("biaya transportasi perpindahan (mobilisasi dan demobilisasi)");
    expect(spkHtml).toContain("biaya pribadi Fasilitator");
    expect(spkHtml).toContain("PASAL 7");

    const spkWithBank = renderSpkDocumentHtml(SAMPLE_FASILITATOR, {
      ...config,
      sertakanRekening: true,
    });
    expect(spkWithBank).toContain("Bank SulutGo");
    expect(spkWithBank).toContain("01102030100886");
    expect(spkWithBank).toContain("a.n. Rocky Smart Lumowa");

    const paktaHtml = renderPaktaIntegritasHtml(SAMPLE_FASILITATOR, config);
    expect(paktaHtml).toContain("PAKTA INTEGRITAS");
    expect(paktaHtml).toContain("Wilayah 2 – Robotic Explorer (PT Jully Tjindrawan Robotik)");
    expect(paktaHtml).toContain("menyediakan dan memastikan telah tersedia fasilitator pengganti");
    expect(paktaHtml).toContain("7106051203880001");
    expect(paktaHtml).toContain("SNT 4, Desa Sukur, Kec. Airmadidi");
    expect(paktaHtml).toContain("Kabupaten Minahasa Utara");
    expect(paktaHtml).toContain("Sulawesi Utara");
    expect(paktaHtml).toContain("Materai Rp10.000");
  });

  it("escapes HTML special characters in document rendering", () => {
    const config = buildDefaultFacilitatorDokumenConfig({
      ...SAMPLE_FASILITATOR,
      namaLengkap: 'Fasil <script>alert("x")</script>',
    });
    const html = renderPaktaIntegritasHtml(
      {
        ...SAMPLE_FASILITATOR,
        namaLengkap: 'Fasil <script>alert("x")</script>',
      },
      config
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("supports Dengan TTD and Tanpa TTD modes for both SPK and Pakta Integritas", () => {
    const base = buildDefaultFacilitatorDokumenConfig(SAMPLE_FASILITATOR);

    const denganTtd = applySignaturePresetMode(base, "DENGAN_TTD");
    expect(resolveSignaturePresetMode(denganTtd, "SPK")).toBe("DENGAN_TTD");
    expect(resolveSignaturePresetMode(denganTtd, "PAKTA")).toBe("DENGAN_TTD");

    const spkDengan = renderSpkDocumentHtml(SAMPLE_FASILITATOR, denganTtd);
    expect(spkDengan).toContain('alt="TTD Pihak Pertama"');
    expect(spkDengan).toContain('alt="TTD Fasilitator"');
    expect(spkDengan).toContain("/signatures/ttd-fasil.png");

    const paktaDengan = renderPaktaIntegritasHtml(SAMPLE_FASILITATOR, denganTtd);
    expect(paktaDengan).toContain('alt="TTD Fasilitator"');
    expect(paktaDengan).toContain("/signatures/ttd-fasil.png");

    const tanpaTtd = applySignaturePresetMode(base, "TANPA_TTD");
    expect(resolveSignaturePresetMode(tanpaTtd, "SPK")).toBe("TANPA_TTD");
    expect(resolveSignaturePresetMode(tanpaTtd, "PAKTA")).toBe("TANPA_TTD");

    const spkTanpa = renderSpkDocumentHtml(SAMPLE_FASILITATOR, tanpaTtd);
    expect(spkTanpa).not.toContain('alt="TTD Pihak Pertama"');
    expect(spkTanpa).not.toContain('alt="TTD Fasilitator"');
    expect(spkTanpa).not.toContain("/signatures/ttd-fasil.png");
    expect(spkTanpa).toContain("Rocky Smart Lumowa, S.Pd., M.Pd.");
    expect(spkTanpa).toContain("JULLY TJINDRAWAN");

    const paktaTanpa = renderPaktaIntegritasHtml(SAMPLE_FASILITATOR, tanpaTtd);
    expect(paktaTanpa).not.toContain('alt="TTD Fasilitator"');
    expect(paktaTanpa).not.toContain("/signatures/ttd-fasil.png");
    expect(paktaTanpa).toContain("Rocky Smart Lumowa, S.Pd., M.Pd.");

    const spkKustom = {
      ...base,
      sertakanTtdPihakPertama: true,
      sertakanTtdFasilitator: false,
    };
    expect(resolveSignaturePresetMode(spkKustom, "SPK")).toBe("KUSTOM");
    expect(resolveSignaturePresetMode(spkKustom, "PAKTA")).toBe("TANPA_TTD");
  });
});
