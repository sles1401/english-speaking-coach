import { jsPDF } from "jspdf";

export interface PdfTip {
  category: string;
  original: string;
  improved: string;
  explanation: string;
}

export interface PdfTranscriptLine {
  source: "user" | "model";
  text: string;
}

export interface PdfExportPayload {
  title?: string;
  modeLabel: string;
  topic?: string;
  dateIso: string;
  focusAreas: string[];
  tips: PdfTip[];
  transcript: PdfTranscriptLine[];
}

export function exportSessionPdf(payload: PdfExportPayload): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(28);
    y += 10;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(30, 41, 59);
    doc.text(text, margin, y);
    y += 18;
  };

  const addWrappedText = (
    text: string,
    options?: { bold?: boolean; size?: number; color?: [number, number, number] },
  ) => {
    const size = options?.size ?? 10.5;
    doc.setFont("helvetica", options?.bold ? "bold" : "normal");
    doc.setFontSize(size);
    const [r, g, b] = options?.color ?? [51, 65, 85];
    doc.setTextColor(r, g, b);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(size * 1.45);
      doc.text(line, margin, y);
      y += size * 1.45;
    }
  };

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(79, 70, 229);
  doc.text(payload.title ?? "SpeakFlow — English Practice Summary", margin, y);
  y += 22;

  addWrappedText(
    `Mode: ${payload.modeLabel}${payload.topic ? `  |  Topic: ${payload.topic}` : ""}`,
    { size: 10, color: [100, 116, 139] },
  );
  addWrappedText(
    `Date: ${new Date(payload.dateIso).toLocaleString()}`,
    { size: 10, color: [100, 116, 139] },
  );
  y += 6;

  // Focus Areas
  if (payload.focusAreas.length > 0) {
    addHeading("Focus Areas");
    for (const area of payload.focusAreas) {
      addWrappedText(`• ${area}`);
    }
  }

  // Language Tips
  addHeading("Language & Grammar Tips");
  if (payload.tips.length === 0) {
    addWrappedText("No tips logged in this session yet.", {
      color: [100, 116, 139],
    });
  } else {
    for (const tip of payload.tips) {
      addWrappedText(`[${tip.category.toUpperCase()}]`, {
        bold: true,
        size: 9.5,
        color: [79, 70, 229],
      });
      addWrappedText(`Instead of: "${tip.original}"`, { color: [185, 28, 28] });
      addWrappedText(`Try: "${tip.improved}"`, {
        bold: true,
        color: [21, 128, 61],
      });
      addWrappedText(tip.explanation);
      y += 6;
    }
  }

  // Transcript
  addHeading("Conversation Transcript");
  if (payload.transcript.length === 0) {
    addWrappedText(
      "No spoken transcript recorded yet. Start a voice session to capture your conversation here.",
      { color: [100, 116, 139] },
    );
  } else {
    for (const line of payload.transcript) {
      const speaker = line.source === "user" ? "You" : "SpeakFlow Coach";
      addWrappedText(`${speaker}: ${line.text}`);
      y += 3;
    }
  }

  const stamp = payload.dateIso.slice(0, 10);
  doc.save(`speakflow-summary-${stamp}.pdf`);
}
