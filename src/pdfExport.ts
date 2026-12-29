import { jsPDF } from "jspdf";

export interface PdfTip {
  category: string;
  original: string;
  improved: string;
  explanation: string;
}

export interface PdfVocabItem {
  word: string;
  meaning: string;
  example: string;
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
  vocabulary?: PdfVocabItem[];
  transcript: PdfTranscriptLine[];
}

export function exportSessionPdf(payload: PdfExportPayload): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = margin;
    }
  };

  // Top Header Banner
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageWidth, 82, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text("SpeakFlow", margin, 36);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(224, 231, 255);
  doc.text(payload.title ?? "English Speaking Practice Report", margin, 56);

  const dateText = new Date(payload.dateIso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  doc.setFontSize(10);
  doc.text(dateText, pageWidth - margin, 36, { align: "right" });

  y = 104;

  // Summary Metadata Card
  const metaHeight = payload.topic ? 68 : 50;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, metaHeight, 8, 8, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Mode: ${payload.modeLabel}`, margin + 14, y + 22);
  doc.text(
    `Tips: ${payload.tips.length}   |   Vocab: ${payload.vocabulary?.length ?? 0}   |   Turns: ${payload.transcript.length}`,
    pageWidth - margin - 14,
    y + 22,
    { align: "right" },
  );

  if (payload.topic) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    const topicLines = doc.splitTextToSize(
      `Topic: ${payload.topic}`,
      contentWidth - 28,
    ) as string[];
    doc.text(topicLines[0], margin + 14, y + 44);
  }

  y += metaHeight + 20;

  const drawSectionTitle = (title: string) => {
    ensureSpace(34);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(30, 41, 59);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;
  };

  // Focus Areas
  if (payload.focusAreas.length > 0) {
    drawSectionTitle("Your Focus Areas");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    for (const area of payload.focusAreas) {
      const lines = doc.splitTextToSize(`•  ${area}`, contentWidth - 10) as string[];
      ensureSpace(lines.length * 14 + 4);
      doc.text(lines, margin + 4, y);
      y += lines.length * 14 + 4;
    }
    y += 10;
  }

  // Vocabulary List
  if (payload.vocabulary && payload.vocabulary.length > 0) {
    drawSectionTitle("Vocabulary List");
    for (const item of payload.vocabulary) {
      const defLines = doc.splitTextToSize(
        `${item.meaning} — e.g. "${item.example}"`,
        contentWidth - 24,
      ) as string[];
      ensureSpace(22 + defLines.length * 14);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(79, 70, 229);
      doc.text(item.word, margin + 6, y);
      y += 14;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.8);
      doc.setTextColor(51, 65, 85);
      doc.text(defLines, margin + 6, y);
      y += defLines.length * 14 + 6;
    }
    y += 6;
  }

  // Language & Pronunciation Tips Cards
  drawSectionTitle("Language & Pronunciation Tips");
  if (payload.tips.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text("No tips logged in this session yet.", margin, y);
    y += 22;
  } else {
    for (const tip of payload.tips) {
      const origLines = doc.splitTextToSize(
        `Original: "${tip.original}"`,
        contentWidth - 28,
      ) as string[];
      const impLines = doc.splitTextToSize(
        `Better:   "${tip.improved}"`,
        contentWidth - 28,
      ) as string[];
      const expLines = doc.splitTextToSize(
        tip.explanation,
        contentWidth - 28,
      ) as string[];

      const cardHeight =
        28 +
        origLines.length * 14 +
        impLines.length * 14 +
        expLines.length * 13 +
        14;
      ensureSpace(cardHeight + 10);

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y, contentWidth, cardHeight, 6, 6, "FD");

      doc.setFillColor(99, 102, 241);
      doc.rect(margin, y, 4, cardHeight, "F");

      let cy = y + 18;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(79, 70, 229);
      doc.text(tip.category.toUpperCase(), margin + 14, cy);
      cy += 16;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(185, 28, 28);
      doc.text(origLines, margin + 14, cy);
      cy += origLines.length * 14;

      doc.setFont("helvetica", "bold");
      doc.setTextColor(21, 128, 61);
      doc.text(impLines, margin + 14, cy);
      cy += impLines.length * 14 + 2;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text(expLines, margin + 14, cy);

      y += cardHeight + 10;
    }
    y += 6;
  }

  // Conversation Transcript
  drawSectionTitle("Conversation Transcript");
  if (payload.transcript.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "No spoken transcript recorded yet. Start a voice session to capture your conversation.",
      margin,
      y,
    );
  } else {
    for (const line of payload.transcript) {
      const isUser = line.source === "user";
      const speaker = isUser ? "You" : "SpeakFlow Coach";
      const bodyLines = doc.splitTextToSize(
        line.text,
        contentWidth - 16,
      ) as string[];
      const blockHeight = 16 + bodyLines.length * 14 + 8;
      ensureSpace(blockHeight);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(
        isUser ? 79 : 15,
        isUser ? 70 : 23,
        isUser ? 229 : 42,
      );
      doc.text(speaker, margin + 8, y);
      y += 14;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);
      doc.text(bodyLines, margin + 8, y);
      y += bodyLines.length * 14 + 8;
    }
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `SpeakFlow English Coach  ·  Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 20,
      { align: "center" },
    );
  }

  const stamp = payload.dateIso.slice(0, 10);
  doc.save(`speakflow-summary-${stamp}.pdf`);
}
