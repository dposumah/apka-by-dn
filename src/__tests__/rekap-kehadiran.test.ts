import { describe, expect, it } from "vitest";
import {
  filterParsedAttendanceByBulan,
  matchFacilitatorFromPdfName,
  parseAttendanceTableFromTabLines,
  parseSchoolRecapFromTabLines,
} from "../lib/rekap-kehadiran";

const ROCKY_SCHOOL_PDF_LINES = [
  "REKAPITULASI\tKEHADIRAN\tMENGAJAR",
  "SNT\t04 MINAHASA\tUTARA",
  "Nama Guru\t: Rocky Smart Lumowa, S.Pd., M.Pd.\tHari Tugas\t: Jumat",
  "Periode",
  "Mata Pelajaran\t: KKA & Ekstrakurikuler Robotik (SMA)\t:11 September 2026 –04\tDesember 2026",
  "No\tHari\tTanggal\tMata Pelajaran / Kegiatan\tKeterangan",
  "Jumat\t11 September 2026 KKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "4\tJumat\t02 Oktober 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuaí jadwal",
  "Jumat\t06 November 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "10\tJumat\t13 November 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "11\tJumat\t20 November 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "12\tJumat\t27 November 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "13\tJumat\t04 Desember 2026\tKKA\tKelas X & Ekskul Robotik\tHadir\tMengajar sesuai jadwal",
  "RINGKASAN\tKEHADIRAN\tMinahasa Utara, 07 Desember 2026",
  "Persentase Kehadiran\t100%",
];

const RIVA_SCHOOL_PDF_LINES = [
  "REKAPITULASI\tKEHADIRAN\tMENGAJAR",
  "SNT\t04 MINAHASA\tUTARA",
  "Nama\tGuru\tRiva Alvi Rona Rori\tHari Tugas\t:Kamis & Jumat",
  "Periode\t: 10 September 2026 - 04 Desember 2026",
  "Mata Pelajaran\t: KKA & Ekstrakurikuler Robotik (SMP)",
  "No\tHari\tTanggal\tMata Pelajaran / Kegiatan\tKehadiran\tGuru\tKeterangan",
  "Kamis\t10 September 2026\tKKA\tKelas VIl (SMP)\tIladir\tMengajar sesuai jadwal",
  "Jumat\t1| Septenmber 2026\tEkskul lRobotik SMP\tHadir\tMengajar sesuai jadwal",
  "iZin",
  "Jumat\t02 Oktober 2026\tEkskul Robotik SMP\tTidak Hadir",
  "Kamis\t1S Oktober 2026\tKKA\tKelas VIl (SMP)\tHadir\tMengajar sesuai jadwal",
  "16\tJumat\t30 Oktober 2026\tEkskul Robotik SMP\tTidak Hadir\tizin",
  "17\tKamis\t05 November 2026 KKA\tKelas VIl (SMP)\tHadir\tMengajar sesuai jadwal",
  "18\tJumat\t06 November 2026\tEkskul Robotik SMP\tHadir\tMengajar sesuai jadwal",
  "19\tKamis\t12 November 2026\tKKA\tKelas VIl (SMP)\tHadir\tMengajar sesuai jadwal",
  "20\tJumat\t13 November 2026\tEkskul Robotik SMP\tHadir\tMengajar sesuai jadwal",
  "21\tKamis\t19 November 2026 KKA\tKelas VI (SMP)\tTidak Hadir\tizin",
  "22\tJumat\t20 November 2026\tEkskul Robotik SMP\tHadir\tMengajar sesuai jadwal",
  "23\tKamis\t26 November 2026\tKKA Kelas VII (SMP)\tHadir\tMengajar sesuai jadwal",
  "24\tJumat\t27 November 2026\tEkskul Robotik SMP\tHadir\tMengajar sesuai jadwal",
  "25\tKamis\t03 Desember 2026\tKKA\tKelas VII (SMP)\tHadir\tMengajar sesuai jadwal",
  "26\tJumat\t04 Desember 2026\tEkskul Robotik SMP\tHadir\tMengajar sesuai jadwa!",
  "RINGKASAN\tKEHADIRAN\t07 Desember 2026",
  "Hadir\t26",
];

describe("parseSchoolRecapFromTabLines & multi-month filtering", () => {
  it("extracts Rocky Smart Lumowa November Hadir dates cleanly and ignores Sep/Oct/Dec", () => {
    const parsed = parseAttendanceTableFromTabLines(ROCKY_SCHOOL_PDF_LINES, "2026-11");
    expect(parsed.bulan).toBe("2026-11");
    expect(parsed.lokasiHint).toContain("SNT 04 MINAHASA UTARA");
    expect(parsed.facilitators).toHaveLength(1);

    const rocky = parsed.facilitators[0];
    expect(rocky.namaPdf).toBe("Rocky Smart Lumowa, S.Pd., M.Pd.");
    expect(rocky.days.map((d) => d.tanggal)).toEqual([
      "2026-11-06",
      "2026-11-13",
      "2026-11-20",
      "2026-11-27",
    ]);
    expect(rocky.absentDays).toBeUndefined();
    expect(rocky.days[0].program).toEqual([
      "Intrakurikuler (KKA)",
      "Ekstrakurikuler Robotik",
    ]);
  });

  it("extracts Riva November Hadir dates (7 days) and catches 19 Nov Tidak Hadir (izin) despite summary typo", () => {
    const parsed = parseAttendanceTableFromTabLines(RIVA_SCHOOL_PDF_LINES, "2026-11");
    expect(parsed.bulan).toBe("2026-11");
    expect(parsed.facilitators).toHaveLength(1);

    const riva = parsed.facilitators[0];
    expect(riva.namaPdf).toBe("Riva Alvi Rona Rori");
    expect(riva.days.map((d) => d.tanggal)).toEqual([
      "2026-11-05",
      "2026-11-06",
      "2026-11-12",
      "2026-11-13",
      "2026-11-20",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(riva.absentDays).toHaveLength(1);
    expect(riva.absentDays?.[0].tanggal).toBe("2026-11-19");
    expect(riva.absentDays?.[0].status.toLowerCase()).toContain("tidak hadir");
    expect(riva.absentDays?.[0].status.toLowerCase()).toContain("izin");
  });

  it("handles OCR quirks in earlier months when parsed without month filter", () => {
    const parsedAll = parseSchoolRecapFromTabLines(RIVA_SCHOOL_PDF_LINES);
    expect(parsedAll.bulan).toBeNull();
    const riva = parsedAll.facilitators[0];
    expect(riva.days.some((d) => d.tanggal === "2026-09-10")).toBe(true);
    expect(riva.days.some((d) => d.tanggal === "2026-09-11")).toBe(true);
    expect(riva.days.some((d) => d.tanggal === "2026-10-15")).toBe(true);
    expect(riva.absentDays?.map((a) => a.tanggal)).toEqual([
      "2026-10-02",
      "2026-10-30",
      "2026-11-19",
    ]);

    const onlyOct = filterParsedAttendanceByBulan(parsedAll, "2026-10");
    expect(onlyOct.facilitators[0].days.map((d) => d.tanggal)).toEqual(["2026-10-15"]);
    expect(onlyOct.facilitators[0].absentDays?.map((a) => a.tanggal)).toEqual([
      "2026-10-02",
      "2026-10-30",
    ]);
  });

  it("matches all 4 school PDF names to master facilitators", () => {
    const master = [
      { id: "1", namaLengkap: "Rocky Smart Lumowa, S.Pd., M.Pd." },
      { id: "2", namaLengkap: "Riva Alvi Rona Rori, S.Pd., M.Pd." },
      { id: "3", namaLengkap: "Chindra Saputra, S.Kom., M.S.I." },
      { id: "4", namaLengkap: "Rando, S.Kom., M.Eng." },
    ];
    expect(matchFacilitatorFromPdfName("Rocky Smart Lumowa, S.Pd., M.Pd.", master)?.id).toBe("1");
    expect(matchFacilitatorFromPdfName("Riva Alvi Rona Rori", master)?.id).toBe("2");
    expect(matchFacilitatorFromPdfName("Chindra Saputra, S.Kom., M.S.I", master)?.id).toBe("3");
    expect(matchFacilitatorFromPdfName("Rando, S.Kom., M.Eng.", master)?.id).toBe("4");
  });
});
