"use client";

export function CounsellorExportPdfButton({
  counsellorName,
  employeeId,
  from,
  to,
}: {
  counsellorName: string;
  employeeId: string;
  from: string;
  to: string;
}) {
  function handleExport() {
    const prev = document.title;
    const who = counsellorName.trim().replace(/\s+/g, "_") || employeeId;
    const range = from || to ? `${from || "start"}_to_${to || "today"}` : "all_time";
    document.title = `Avviare_Counsellor_${who}_${range}`;
    window.print();
    setTimeout(() => {
      document.title = prev;
    }, 300);
  }

  return (
    <button
      type="button"
      className="btn btn-sm text-white"
      style={{ background: "#0B7200", borderColor: "#0B7200" }}
      onClick={handleExport}
    >
      <i className="fas fa-file-pdf mr-1" /> Export PDF
    </button>
  );
}
