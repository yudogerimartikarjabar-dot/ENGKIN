import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AnalyzedAttachment,
  AttachmentKind,
  ExcelAnalysisData,
  UserProfile,
} from '../types/ekinerja';
import { analyzeTabularRows, formatTanggalIndoShort } from '../utils/ekinerjaLogic';

interface AttachmentUploaderCardProps {
  currentUser: UserProfile;
  attachments: AnalyzedAttachment[];
  selectedDate: string;
  onAddAttachment: (attachment: AnalyzedAttachment) => void;
  onRemoveAttachment: (idLampiran: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

function detectFileKind(file: File): AttachmentKind | null {
  const lower = file.name.toLowerCase();
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(lower)) {
    return 'image';
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return 'excel';
  }
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    file.type.includes('wordprocessingml')
  ) {
    return 'word';
  }
  return null;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca isi berkas.'));
    reader.readAsDataURL(file);
  });
}

function readAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error('Format buffer tidak valid.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas Excel.'));
    reader.readAsArrayBuffer(file);
  });
}

function compressImageDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_W = 1000;
      const scale = Math.min(1, MAX_W / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      } else {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const AttachmentUploaderCard: React.FC<AttachmentUploaderCardProps> = ({
  currentUser,
  attachments,
  selectedDate,
  onAddAttachment,
  onRemoveAttachment,
  onNotify,
}) => {
  const [analyzing, setAnalyzing] = useState(false);

  const myAttachments = attachments.filter((a) => a.ID_User === currentUser.ID_User);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const fileKind = detectFileKind(file);
    if (!fileKind) {
      onNotify(
        'Format berkas belum didukung. Unggah Gambar, Excel (.xlsx/.csv), PDF, atau Word (.docx).',
        true,
      );
      return;
    }

    setAnalyzing(true);
    try {
      let excelData: ExcelAnalysisData | undefined;
      let excelSummaryText = '';
      let base64Data = '';
      let previewDataUrl = '';

      if (fileKind === 'excel') {
        const buffer = await readAsArrayBuffer(file);
        const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
        const sheetName = wb.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
          defval: '',
        });
        excelData = analyzeTabularRows(rows, file.name, sheetName);
        excelSummaryText = `${excelData.insight}\nStatistik Numerik: ${excelData.numericStats
          .map((n) => `${n.kolom} (Total=${n.total}, Rerata=${n.rataRata}, Min=${n.minimum}, Maks=${n.maksimum})`)
          .join('; ')}`;
      } else if (fileKind === 'image') {
        const rawUrl = await readAsDataUrl(file);
        previewDataUrl = await compressImageDataUrl(rawUrl);
        base64Data = previewDataUrl;
      } else {
        base64Data = await readAsDataUrl(file);
      }

      let ringkasan = '';
      let temuan: string[] = [];
      let rekomendasi = '';

      try {
        const res = await fetch('/api/ai/analyze-attachment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            fileType: fileKind,
            mimeType: file.type,
            base64Data: base64Data || undefined,
            excelSummaryText: excelSummaryText || undefined,
          }),
        });
        const data = (await res.json()) as {
          success?: boolean;
          data?: {
            ringkasanAkademis?: string;
            temuanUtama?: string[];
            rekomendasi?: string;
          };
        };
        if (res.ok && data.success && data.data?.ringkasanAkademis) {
          ringkasan = data.data.ringkasanAkademis;
          temuan = Array.isArray(data.data.temuanUtama) ? data.data.temuanUtama : [];
          rekomendasi = data.data.rekomendasi || '';
        }
      } catch {
        // fallback below if Gemini API key not set or offline
      }

      if (!ringkasan) {
        if (excelData) {
          ringkasan = excelData.insight;
          temuan = excelData.numericStats.map(
            (n) =>
              `Indikator ${n.kolom}: total akumulasi ${n.total.toLocaleString('id-ID')} dengan rerata ${n.rataRata.toLocaleString('id-ID')}.`,
          );
          rekomendasi =
            'Data kuantitatif dari berkas Excel ini direkomendasikan sebagai bukti pendukung objektif pada halaman lampiran akhir laporan kinerja.';
        } else {
          ringkasan = `Dokumen pendukung berformat ${fileKind.toUpperCase()} dengan nama berkas "${file.name}" telah diunggah dan tercatat secara sistematis sebagai instrumen validasi kegiatan kedinasan pada tanggal ${formatTanggalIndoShort(selectedDate)}.`;
          temuan = [
            `Berkas ${file.name} terklasifikasi sebagai bukti dukung format ${fileKind.toUpperCase()}.`,
            `Ukuran berkas tercatat sebesar ${Math.max(1, Math.round(file.size / 1024))} KB.`,
          ];
          rekomendasi =
            'Lampiran ini disematkan pada halaman akhir laporan kinerja harian untuk mendukung akuntabilitas capaian.';
        }
      }

      const attachment: AnalyzedAttachment = {
        ID_Lampiran: `LAM-${Date.now().toString().slice(-6)}`,
        ID_User: currentUser.ID_User,
        Tanggal: selectedDate,
        File_Name: file.name,
        File_Type: fileKind,
        Mime_Type: file.type || '',
        Ringkasan_Akademis: ringkasan,
        Temuan_Utama: temuan,
        Rekomendasi: rekomendasi,
        Preview_Data_URL: previewDataUrl || undefined,
        Excel_Data: excelData,
        Created_At: new Date().toISOString(),
      };

      onAddAttachment(attachment);
      onNotify(`Berkas "${file.name}" berhasil dianalisis dan dilampirkan ke akhir laporan.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menganalisis dokumen lampiran.';
      onNotify(msg, true);
    } finally {
      setAnalyzing(false);
    }
  };

  const renderBadgeIcon = (kind: AttachmentKind) => {
    if (kind === 'excel') return <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />;
    if (kind === 'image') return <ImageIcon className="w-4 h-4 text-blue-700" aria-hidden="true" />;
    return <FileText className="w-4 h-4 text-rose-700" aria-hidden="true" />;
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">
            Analisis Data &amp; Dokumen Pendukung (Gambar, Excel, PDF, Word)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Unggah dokumen bukti atau data pendukung. Sistem membaca konten berkas menjadi narasi analisis akademis dan melampirkannya pada halaman paling akhir setelah seluruh laporan harian terekap.
          </p>
        </div>

        <label
          data-testid="upload-attachment-label"
          className="cursor-pointer bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          {analyzing ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{analyzing ? 'Menganalisis Dokumen...' : 'Unggah & Analisis Berkas'}</span>
          <input
            type="file"
            accept="image/*,.xlsx,.xls,.csv,.pdf,.docx,.doc"
            aria-label="Unggah dan analisis Gambar, Excel, PDF, atau Word"
            disabled={analyzing}
            onChange={(e) => void handleFileUpload(e)}
            className="sr-only"
          />
        </label>
      </div>

      {!myAttachments.length ? (
        <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
          Belum ada berkas dokumen tambahan yang diunggah. Anda dapat mengunggah foto dokumen, rekap Excel, PDF, atau berkas Word (.docx) untuk dianalisis.
        </div>
      ) : (
        <div className="space-y-3">
          {myAttachments.map((att) => (
            <article
              key={att.ID_Lampiran}
              data-testid={`attachment-item-${att.ID_Lampiran}`}
              className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {renderBadgeIcon(att.File_Type)}
                  <span className="text-xs font-extrabold text-slate-900 truncate">
                    {att.File_Name}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold uppercase text-slate-700">
                    {att.File_Type}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveAttachment(att.ID_Lampiran);
                    onNotify(`Lampiran "${att.File_Name}" dihapus.`);
                  }}
                  aria-label={`Hapus lampiran ${att.File_Name}`}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{att.Ringkasan_Akademis}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
