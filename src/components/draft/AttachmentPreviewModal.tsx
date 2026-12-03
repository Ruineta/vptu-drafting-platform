'use client';

import React from 'react';
import { X, FileText, Download, Printer } from 'lucide-react';

export interface AttachmentPreviewData {
  title: string;
  doc_number?: string;
  file_url?: string;
  ref_type?: string;
  issued_date?: string;
  orientation_text?: string;
}

interface AttachmentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  attachment: AttachmentPreviewData | null;
  taskTitle: string;
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  isOpen,
  onClose,
  attachment,
  taskTitle,
}) => {
  if (!isOpen || !attachment) return null;

  const docNumber = attachment.doc_number || '124-TB/TU';
  const issuedDate = attachment.issued_date || 'ngày 10 tháng 01 năm 2026';
  const orientation =
    attachment.orientation_text ||
    'Bám sát chỉ đạo của Thường trực Thành ủy và các quy định của Trung ương; bảo đảm tính khả thi, phân công rõ người, rõ việc, rõ tiến độ và trách nhiệm.';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header Modal - Căn giữa tiêu đề, nút đóng góc phải */}
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {attachment.title || 'Văn bản giao nhiệm vụ'}
              </p>
              <p className="text-[11px] text-slate-500">
                Số hiệu: {docNumber} • Tài liệu liên quan đính kèm hồ sơ • Có hiệu lực
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-800 hover:bg-slate-100 transition"
              title="In tài liệu"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                alert(`Tải tệp đính kèm: ${attachment.file_url || `${docNumber}.pdf`}`);
              }}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-blue-800 hover:bg-slate-100 transition"
              title="Tải tệp đính kèm về máy"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              title="Đóng cửa sổ"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Nội dung xem văn bản căn cứ A4 mô phỏng chuẩn thể thức Đảng */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#e8edf3] flex justify-center">
          <div className="max-w-[760px] w-full bg-white shadow-xl p-8 sm:p-14 border border-slate-200 text-slate-900 leading-relaxed font-serif text-[15px]">
            {/* Đầu trang thể thức */}
            <div className="flex justify-between items-start gap-4 pb-6 border-b border-slate-200 mb-6">
              <div className="text-center">
                <p className="font-bold uppercase text-xs sm:text-sm tracking-wide">
                  ĐẢNG BỘ THÀNH PHỐ HÀ NỘI
                </p>
                <p className="font-bold uppercase text-xs sm:text-sm tracking-wide">
                  VĂN PHÒNG THÀNH ỦY
                </p>
                <div className="w-16 h-0.5 bg-slate-900 mx-auto my-1" />
                <p className="text-xs text-slate-700 mt-1 font-sans">
                  Số: {docNumber}
                </p>
              </div>

              <div className="text-center">
                <p className="font-bold uppercase text-xs sm:text-sm tracking-wide">
                  ĐẢNG CỘNG SẢN VIỆT NAM
                </p>
                <div className="w-24 h-0.5 bg-slate-900 mx-auto my-1" />
                <p className="text-xs italic text-slate-700 mt-1">
                  Hà Nội, {issuedDate}
                </p>
              </div>
            </div>

            {/* Tiêu đề văn bản căn cứ */}
            <div className="text-center my-6 space-y-1.5">
              <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wide">
                THÔNG BÁO
              </h2>
              <p className="font-bold text-sm sm:text-base leading-snug max-w-xl mx-auto">
                Ý kiến chỉ đạo của Thường trực Thành ủy về việc giao nhiệm vụ xây dựng dự thảo văn bản
              </p>
            </div>

            {/* Nội dung toàn văn */}
            <div className="space-y-4 text-justify leading-relaxed">
              <p className="indent-8">
                Căn cứ Quy chế làm việc của Ban Chấp hành Đảng bộ Thành phố, Ban Thường vụ Thành ủy và Thường trực Thành ủy Hà Nội khóa XVII;
              </p>
              <p className="indent-8">
                Căn cứ Chương trình công tác trọng tâm và yêu cầu thực tiễn triển khai các nhiệm vụ chính trị của Thành phố; Thường trực Thành ủy kết luận và chỉ đạo như sau:
              </p>

              <div className="space-y-2.5 pt-2">
                <p>
                  <strong>1. Giao nhiệm vụ xây dựng dự thảo:</strong> Giao Văn phòng Thành ủy chủ trì, phối hợp chặt chẽ với các phòng ban chuyên môn và các sở, ngành liên quan khẩn trương tổ chức nghiên cứu, xây dựng hoàn thiện bộ hồ sơ dự thảo:
                </p>
                <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200 font-sans text-sm font-semibold text-blue-900">
                  {taskTitle}
                </div>

                <p>
                  <strong>2. Phân công trách nhiệm tổ chức thực hiện:</strong>
                </p>
                <ul className="list-disc pl-8 space-y-1 font-sans text-sm">
                  <li>
                    Phân công đồng chí Lãnh đạo Văn phòng trực tiếp phụ trách chỉ đạo toàn diện tiến độ và chất lượng dự thảo văn bản.
                  </li>
                  <li>
                    Giao Chuyên viên chủ trì thuộc phòng chuyên môn tham mưu khởi tạo hồ sơ trên hệ thống số hóa, xây dựng khung đề cương chi tiết trình duyệt và điều phối các đơn vị tham gia biên soạn theo đề mục.
                  </li>
                </ul>

                <p>
                  <strong>3. Định hướng chỉ đạo cốt lõi của Lãnh đạo:</strong>
                </p>
                <div className="p-3.5 bg-amber-50/80 rounded-lg border border-amber-200/80 text-amber-950 font-sans text-sm leading-relaxed">
                  {orientation}
                </div>

                <p>
                  <strong>4. Lộ trình và thời hạn hoàn thành:</strong> Đơn vị chủ trì tập trung hoàn thiện dự thảo lấy ý kiến, tổ chức lấy ý kiến phản biện của Tổ Biên tập và tổng hợp Bảng tiếp thu - giải trình báo cáo Thường trực Thành ủy xem xét, phê duyệt theo đúng quy định.
                </p>
              </div>
            </div>

            {/* Chân trang Nơi nhận & Ký tên */}
            <div className="flex justify-between items-start pt-10 mt-8 border-t border-slate-200 text-xs sm:text-sm">
              <div className="text-[12px] text-slate-600 font-sans leading-relaxed">
                <p className="font-bold text-slate-800">Nơi nhận:</p>
                <p>- Thường trực Thành ủy (để b/c);</p>
                <p>- Lãnh đạo Văn phòng Thành ủy;</p>
                <p>- Phòng Tổng hợp (để thực hiện);</p>
                <p>- Các phòng chuyên môn liên quan;</p>
                <p>- Lưu: VT, TH.</p>
              </div>

              <div className="text-center space-y-1">
                <p className="font-bold uppercase text-xs sm:text-sm">
                  K/T CHÁNH VĂN PHÒNG
                </p>
                <p className="font-bold uppercase text-xs sm:text-sm">
                  PHÓ CHÁNH VĂN PHÒNG
                </p>
                <div className="pt-12 font-sans font-bold text-sm text-slate-900">
                  Nguyễn Văn An
                </div>
                <p className="text-[11px] text-slate-500 font-sans italic">
                  (Đã ký điện tử)
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

