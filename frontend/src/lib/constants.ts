import { WorkflowState, PendingGate, TaskRole, SystemRole } from './types';

// State machine
export const WORKFLOW_STATE_LABELS: Record<string, string> = {
  INITIAL: 'Khởi tạo đề cương',
  OUTLINE_LOCKED: 'Đã phê duyệt đề cương',
  V1_DRAFTING: 'Đang soạn thảo',
  FEEDBACK_COLLECTED: 'Đang lấy ý kiến phản biện',
  V2_REVISING: 'Tiếp thu, hoàn thiện',
  V2_FINALIZED: 'Đã đóng gói hồ sơ',
};

export const getWorkflowStateLabel = (state?: string | null): string => {
  if (!state) return '—';
  return WORKFLOW_STATE_LABELS[state.toUpperCase()] || 'Đang xử lý';
};

export const WORKFLOW_STATE_BADGE: Record<WorkflowState, { bg: string; text: string; border: string }> = {
  INITIAL: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300' },
  OUTLINE_LOCKED: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  V1_DRAFTING: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200' },
  FEEDBACK_COLLECTED: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  V2_REVISING: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  V2_FINALIZED: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200' },
};

// Trạng thái trung gian giữa các state
export const PENDING_GATE_LABELS: Record<string, string> = {
  NONE: '',
  OUTLINE_REVIEW: 'Chờ duyệt đề cương',
  V1_RELEASE_REVIEW: 'Chờ duyệt phát hành xin ý kiến',
  READY_TO_SIGN: 'Chờ phê duyệt',
};

export const getPendingGateLabel = (gate?: string | null): string => {
  if (!gate || gate === 'NONE') return '';
  return PENDING_GATE_LABELS[gate.toUpperCase()] || 'Đang chờ duyệt';
};

export const PENDING_GATE_BADGE: Record<PendingGate, { bg: string; text: string; border: string }> = {
  NONE: { bg: 'bg-transparent', text: 'text-slate-400', border: 'border-transparent' },
  OUTLINE_REVIEW: { bg: 'bg-amber-100', text: 'text-amber-900', border: 'border-amber-300' },
  V1_RELEASE_REVIEW: { bg: 'bg-orange-100', text: 'text-orange-900', border: 'border-orange-300' },
  READY_TO_SIGN: { bg: 'bg-emerald-100', text: 'text-emerald-900', border: 'border-emerald-300' },
};

// Tác nhân
export const TASK_ROLE_LABELS: Record<string, string> = {
  LEADER: 'Lãnh đạo phụ trách',
  LEAD_AUTHOR: 'Chuyên viên chủ trì',
  SECTION_AUTHOR: 'Chuyên viên biên soạn',
  COLLABORATOR: 'Chuyên viên phối hợp',
  REVIEWER: 'Cán bộ góp ý phản biện',
};

export const getTaskRoleLabel = (role?: string | null): string => {
  if (!role) return 'Thành viên tham gia';
  return TASK_ROLE_LABELS[role.toUpperCase()] || 'Chuyên viên phối hợp';
};

export const SYSTEM_ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Quản trị hệ thống',
  LEADER: 'Lãnh đạo Văn phòng',
  STAFF: 'Chuyên viên',
};

export const getSystemRoleLabel = (role?: string | null): string => {
  if (!role) return 'Cán bộ';
  return SYSTEM_ROLE_LABELS[role.toUpperCase()] || 'Chuyên viên';
};

// Danh mục các hành động chuyển trạng thái FSM hợp lệ (đã loại bỏ các bước Linter/Thể thức tự động)
export const FSM_TRANSITION_ACTIONS: readonly string[] = [
  'SUBMIT_OUTLINE',
  'APPROVE_OUTLINE',
  'RETURN_OUTLINE',
  'REOPEN_OUTLINE',
  'START_DRAFTING',
  'SUBMIT_V1',
  'REQUEST_RELEASE_V1',
  'RETURN_V1',
  'RELEASE_V1',
  'CLOSE_FEEDBACK',
  'EXTEND_FEEDBACK',
  'SUBMIT_V2',
  'RETURN_V2',
  'REQUEST_REDRAFT',
  'SIGN_PACKAGE',
  'SIGN_AND_FINALIZE',
] as const;

export const ACTION_LABELS: Record<string, string> = {
  SUBMIT_OUTLINE: 'Trình duyệt đề cương',
  APPROVE_OUTLINE: 'Phê duyệt đề cương',
  RETURN_OUTLINE: 'Yêu cầu sửa đề cương',
  REOPEN_OUTLINE: 'Mở lại đề cương',
  START_DRAFTING: 'Bắt đầu soạn thảo',
  SUBMIT_V1: 'Trình phát hành lấy ý kiến',
  REQUEST_RELEASE_V1: 'Trình phát hành lấy ý kiến',
  RELEASE_V1: 'Phê duyệt phát hành lấy ý kiến',
  RETURN_V1: 'Yêu cầu hoàn thiện lại dự thảo',
  CLOSE_FEEDBACK: 'Chốt góp ý, hoàn thiện',
  EXTEND_FEEDBACK: 'Gia hạn lấy ý kiến',
  SUBMIT_V2: 'Trình Lãnh đạo phê duyệt',
  RETURN_V2: 'Yêu cầu sửa bản hoàn thiện',
  READY_PACKAGE: 'Hoàn tất đóng gói hồ sơ',
  REQUEST_REDRAFT: 'Yêu cầu tiếp thu chỉnh sửa lại',
  SIGN_AND_FINALIZE: 'Phê duyệt, đóng gói hồ sơ',
  SIGN_PACKAGE: 'Phê duyệt, đóng gói hồ sơ',
};

export const WORKFLOW_STEPS: Array<{ state: WorkflowState; label: string }> = [
  { state: 'INITIAL', label: '1. Khởi tạo' },
  { state: 'OUTLINE_LOCKED', label: '2. Duyệt đề cương' },
  { state: 'V1_DRAFTING', label: '3. Soạn thảo dự thảo' },
  { state: 'FEEDBACK_COLLECTED', label: '4. Thu nhận phản biện' },
  { state: 'V2_REVISING', label: '5. Tiếp thu, hoàn thiện' },
  { state: 'V2_FINALIZED', label: '6. Đóng gói hồ sơ' },
];

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  KE_HOACH: 'Kế hoạch',
  NGHI_QUYET: 'Nghị quyết',
  CHI_THI: 'Chỉ thị',
  QUY_DINH: 'Quy định',
  QUY_CHE: 'Quy chế',
  DE_AN: 'Đề án',
  TO_TRINH: 'Tờ trình',
  BAO_CAO: 'Báo cáo',
  THONG_BAO: 'Thông báo',
  THONG_TRI: 'Thông tri',
  QUYET_DINH: 'Quyết định',
  KET_LUAN: 'Kết luận',
  CHUONG_TRINH: 'Chương trình',
  HUONG_DAN: 'Hướng dẫn',
  CONG_VAN: 'Công văn',
};

export const DOCUMENT_TYPE_SHORT_CODES: Record<string, string> = {
  KE_HOACH: 'KH/TU',
  NGHI_QUYET: 'NQ/TU',
  CHI_THI: 'CT/TU',
  QUY_DINH: 'QĐi/TU',
  QUY_CHE: 'QC/TU',
  DE_AN: 'ĐA/TU',
  TO_TRINH: 'TTr/VPTU',
  BAO_CAO: 'BC/TU',
  THONG_BAO: 'TB/TU',
  THONG_TRI: 'TT/TU',
  QUYET_DINH: 'QĐ/TU',
  KET_LUAN: 'KL/TU',
  CHUONG_TRINH: 'CTr/TU',
  HUONG_DAN: 'HD/VPTU',
  CONG_VAN: 'CV/VPTU',
};

export const getDocumentTypeLabel = (type?: string | null): string => {
  if (!type) return 'Văn bản';
  const upper = type.trim().toUpperCase();
  if (DOCUMENT_TYPE_LABELS[upper]) {
    return DOCUMENT_TYPE_LABELS[upper];
  }
  // Nếu người dùng tạo văn bản với tên tiếng Việt đầy đủ (VD: "Nghị quyết của Ban Thường vụ...")
  if (!/^[A-Z0-9_]+$/.test(type.trim())) {
    return type.trim();
  }
  return 'Văn bản hành chính';
};

export const getDocumentShortCode = (type?: string | null, kind?: string): string => {
  if (kind === 'TO_TRINH') return 'TTr/VPTU';
  if (!type) return 'VB/TU';
  const upper = type.trim().toUpperCase();
  return DOCUMENT_TYPE_SHORT_CODES[upper] || 'VB/TU';
};

export const PREAMBLE_SECTION_CODE = 'SEC_PREAMBLE';

export const isPreambleSection = (sec?: { code?: string | null } | null): boolean =>
  Boolean(sec?.code && sec.code.toUpperCase() === PREAMBLE_SECTION_CODE);

export interface DocumentTemplateSection {
  code: string;
  title: string;
  description: string;
}

export interface DocumentTemplate {
  outlineHtml: string;
  defaultSections: DocumentTemplateSection[];
}

export const getDocumentTemplateByType = (docType?: string | null, title?: string): DocumentTemplate => {
  const upper = (docType || 'KE_HOACH').trim().toUpperCase();
  const docLabel = getDocumentTypeLabel(upper);
  const cleanTitle = title?.trim() || '...';

  const preambleItem: DocumentTemplateSection = {
    code: PREAMBLE_SECTION_CODE,
    title: 'Lời mở đầu / Căn cứ ban hành',
    description: `Đoạn căn cứ thực tiễn, chủ trương, nghị quyết và văn bản chỉ đạo ban hành ${docLabel.toLowerCase()} "${cleanTitle}".`,
  };

  if (upper === 'DE_AN') {
    return {
      outlineHtml:
        '<p><strong>Lời mở đầu / Căn cứ ban hành</strong></p>' +
        '<p>Thực hiện nghị quyết, chương trình hành động của Đảng và căn cứ tình hình thực tiễn ban hành Đề án.</p>' +
        '<p><strong>I. SỰ CẦN THIẾT BAN HÀNH ĐỀ ÁN</strong></p>' +
        '<p>Đánh giá thực trạng, kết quả đạt được, hạn chế và nguyên nhân đòi hỏi phải xây dựng Đề án.</p>' +
        '<p><strong>II. MỤC TIÊU, QUAN ĐIỂM VÀ CHỈ TIÊU CHỦ YẾU</strong></p>' +
        '<p>Xác định mục tiêu tổng quát, các chỉ tiêu cụ thể theo từng giai đoạn và quan điểm chỉ đạo.</p>' +
        '<p><strong>III. NHIỆM VỤ VÀ GIẢI PHÁP TRỌNG TÂM</strong></p>' +
        '<p>Hệ thống nhóm nhiệm vụ, giải pháp đột phá, lộ trình và phân bổ nguồn lực thực hiện.</p>' +
        '<p><strong>IV. TỔ CHỨC THỰC HIỆN</strong></p>' +
        '<p>Phân công trách nhiệm của các cấp ủy, cơ quan chủ trì, đơn vị phối hợp và chế độ báo cáo.</p>',
      defaultSections: [
        preambleItem,
        { code: 'SEC_I', title: 'I. SỰ CẦN THIẾT BAN HÀNH ĐỀ ÁN', description: 'Thực trạng, kết quả, hạn chế và sự cần thiết.' },
        { code: 'SEC_II', title: 'II. MỤC TIÊU, QUAN ĐIỂM VÀ CHỈ TIÊU CHỦ YẾU', description: 'Mục tiêu tổng quát, chỉ tiêu cụ thể.' },
        { code: 'SEC_III', title: 'III. NHIỆM VỤ VÀ GIẢI PHÁP TRỌNG TÂM', description: 'Nhóm nhiệm vụ, giải pháp và nguồn lực.' },
        { code: 'SEC_IV', title: 'IV. TỔ CHỨC THỰC HIỆN', description: 'Trách nhiệm thực hiện và theo dõi, đôn đốc.' },
      ],
    };
  }

  if (upper === 'QUY_DINH' || upper === 'QUY_CHE' || upper === 'QUYET_DINH') {
    return {
      outlineHtml:
        '<p><strong>Lời mở đầu / Căn cứ ban hành</strong></p>' +
        '<p>Căn cứ Điều lệ Đảng, các quy định của Trung ương và Quy chế làm việc của Ban Chấp hành Đảng bộ Thành phố.</p>' +
        '<p><strong>Chương I. QUY ĐỊNH CHUNG</strong></p>' +
        '<p>Phạm vi điều chỉnh, đối tượng áp dụng và nguyên tắc thực hiện.</p>' +
        '<p><strong>Chương II. NỘI DUNG CỤ THỂ VÀ THẨM QUYỀN TRÁCH NHIỆM</strong></p>' +
        '<p>Quy định chi tiết tiêu chuẩn, trình tự, thủ tục và phân cấp thẩm quyền.</p>' +
        '<p><strong>Chương III. ĐIỀU KHOẢN THI HÀNH</strong></p>' +
        '<p>Hiệu lực thi hành, trách nhiệm hướng dẫn và kiểm tra thực hiện.</p>',
      defaultSections: [
        preambleItem,
        { code: 'SEC_I', title: 'Chương I. QUY ĐỊNH CHUNG', description: 'Phạm vi điều chỉnh, đối tượng và nguyên tắc.' },
        { code: 'SEC_II', title: 'Chương II. NỘI DUNG VÀ TRÁCH NHIỆM THỰC HIỆN', description: 'Các điều khoản quy định cụ thể.' },
        { code: 'SEC_III', title: 'Chương III. ĐIỀU KHOẢN THI HÀNH', description: 'Hiệu lực và tổ chức thi hành.' },
      ],
    };
  }

  if (upper === 'NGHI_QUYET' || upper === 'CHI_THI' || upper === 'KET_LUAN' || upper === 'THONG_TRI') {
    return {
      outlineHtml:
        '<p><strong>Lời mở đầu / Căn cứ ban hành</strong></p>' +
        '<p>Nêu bối cảnh, căn cứ chính trị và kết quả đánh giá tình hình dẫn đến việc ban hành văn bản chỉ đạo.</p>' +
        '<p><strong>I. QUAN ĐIỂM, MỤC TIÊU CHỈ ĐẠO</strong></p>' +
        '<p>Xác định rõ tư tưởng chỉ đạo xuyên suốt và mục tiêu trọng tâm.</p>' +
        '<p><strong>II. NHIỆM VỤ VÀ GIẢI PHÁP CHỦ YẾU</strong></p>' +
        '<p>Các yêu cầu, nhiệm vụ trọng tâm giao cho các cấp ủy, cơ quan, đơn vị thực hiện.</p>' +
        '<p><strong>III. TỔ CHỨC THỰC HIỆN</strong></p>' +
        '<p>Phân công quán triệt, kiểm tra, giám sát và chế độ thông tin báo cáo.</p>',
      defaultSections: [
        preambleItem,
        { code: 'SEC_I', title: 'I. QUAN ĐIỂM, MỤC TIÊU CHỈ ĐẠO', description: 'Quan điểm và mục tiêu trọng tâm.' },
        { code: 'SEC_II', title: 'II. NHIỆM VỤ VÀ GIẢI PHÁP CHỦ YẾU', description: 'Các nhiệm vụ, giải pháp cụ thể.' },
        { code: 'SEC_III', title: 'III. TỔ CHỨC THỰC HIỆN', description: 'Phân công thực hiện và kiểm tra.' },
      ],
    };
  }

  if (upper === 'BAO_CAO' || upper === 'THONG_BAO') {
    return {
      outlineHtml:
        '<p><strong>Lời mở đầu / Bối cảnh báo cáo</strong></p>' +
        '<p>Nêu khái quát cơ sở, kỳ báo cáo và phạm vi tổng hợp tình hình.</p>' +
        '<p><strong>I. TÌNH HÌNH VÀ KẾT QUẢ THỰC HIỆN</strong></p>' +
        '<p>Tổng hợp kết quả nổi bật, số liệu đánh giá và chuyển biến thực tiễn.</p>' +
        '<p><strong>II. HẠN CHẾ, NGUYÊN NHÂN VÀ BÀI HỌC KINH NGHIỆM</strong></p>' +
        '<p>Chỉ rõ tồn tại, điểm nghẽn và nguyên nhân chủ quan, khách quan.</p>' +
        '<p><strong>III. NHIỆM VỤ, GIẢI PHÁP TRỌNG TÂM THỜI GIAN TỚI</strong></p>' +
        '<p>Đề xuất phương hướng, nhiệm vụ trọng tâm và kiến nghị chỉ đạo.</p>',
      defaultSections: [
        preambleItem,
        { code: 'SEC_I', title: 'I. TÌNH HÌNH VÀ KẾT QUẢ THỰC HIỆN', description: 'Kết quả đạt được.' },
        { code: 'SEC_II', title: 'II. HẠN CHẾ, NGUYÊN NHÂN', description: 'Tồn tại và nguyên nhân.' },
        { code: 'SEC_III', title: 'III. NHIỆM VỤ TRỌNG TÂM VÀ KIẾN NGHỊ', description: 'Phương hướng và đề xuất.' },
      ],
    };
  }

  // Mặc định: KE_HOACH và các loại còn lại
  return {
    outlineHtml:
      '<p><strong>Lời mở đầu / Căn cứ ban hành</strong></p>' +
      '<p>Thực hiện nghị quyết, chỉ thị, chương trình công tác của cấp trên và căn cứ tình hình thực tiễn.</p>' +
      '<p><strong>I. MỤC ĐÍCH, YÊU CẦU</strong></p>' +
      '<p>Xác định mục đích, yêu cầu trọng tâm và nguyên tắc triển khai thực hiện.</p>' +
      '<p><strong>II. NỘI DUNG, NHIỆM VỤ VÀ LỘ TRÌNH THỰC HIỆN</strong></p>' +
      '<p>Phân định rõ nhóm nhiệm vụ, thời gian hoàn thành và sản phẩm đầu ra.</p>' +
      '<p><strong>III. TỔ CHỨC THỰC HIỆN</strong></p>' +
      '<p>Phân công trách nhiệm của các cơ quan chủ trì, đơn vị phối hợp và chế độ báo cáo.</p>',
    defaultSections: [
      preambleItem,
      { code: 'SEC_I', title: 'I. MỤC ĐÍCH, YÊU CẦU', description: 'Mục đích và yêu cầu triển khai.' },
      { code: 'SEC_II', title: 'II. NỘI DUNG, NHIỆM VỤ VÀ GIẢI PHÁP CHỦ YẾU', description: 'Nhiệm vụ, lộ trình và giải pháp.' },
      { code: 'SEC_III', title: 'III. TỔ CHỨC THỰC HIỆN', description: 'Phân công cơ quan chủ trì, phối hợp.' },
    ],
  };
};

export const DOCUMENT_KIND_LABELS: Record<string, string> = {
  DU_THAO: 'Dự thảo văn bản chính',
  TO_TRINH: 'Tờ trình kèm theo',
  EXPLANATION: 'Bảng tổng hợp tiếp thu - giải trình',
  BANG_GIAI_TRINH: 'Bảng tổng hợp tiếp thu - giải trình',
  CAN_CU_PHAP_LY: 'Danh mục tài liệu liên quan',
  TAI_LIEU_LIEN_QUAN: 'Danh mục tài liệu liên quan',
  THAM_TRA_THE_THUC: 'Báo cáo thẩm tra thể thức',
  DU_THAO_V2: 'Dự thảo văn bản hoàn thiện',
};

export const getDocumentKindLabel = (kind?: string | null): string => {
  if (!kind) return 'Văn bản hồ sơ';
  return DOCUMENT_KIND_LABELS[kind.toUpperCase()] || 'Tài liệu hồ sơ';
};

export const getDocumentVersionLabel = (version?: string | null): string => {
  if (!version) return 'Bản dự thảo';
  const v = version.toUpperCase();
  if (v === 'V1') return 'Bản dự thảo lấy ý kiến';
  if (v === 'V2') return 'Bản dự thảo hoàn thiện';
  return 'Bản dự thảo';
};

export const formatCleanTitle = (text?: string | null): string => {
  if (!text) return '';
  return text
    .replace(/\(Dự thảo V2 tiếp thu\)/gi, '(Bản hoàn thiện)')
    .replace(/\(V2 hoàn thiện\)/gi, '(Bản hoàn thiện)')
    .replace(/\(V2\)/gi, '(Bản hoàn thiện)')
    .replace(/\(V1\)/gi, '(Bản lấy ý kiến)')
    .replace(/\bDự thảo V2\b/gi, 'Dự thảo hoàn thiện')
    .replace(/\bDự thảo V1\b/gi, 'Dự thảo lấy ý kiến');
};

// Ánh xạ phương án xử lý phản biện
export const RESOLUTION_LABELS: Record<string, string> = {
  PENDING: 'Chờ xử lý',
  ACCEPTED: 'Đã tiếp thu',
  PARTIAL: 'Tiếp thu một phần',
  EXPLAINED: 'Giải trình giữ nguyên',
  REJECTED: 'Không tiếp thu',
};

export const getResolutionLabel = (res?: string | null): string => {
  if (!res) return 'Chờ xử lý';
  return RESOLUTION_LABELS[res.toUpperCase()] || 'Chờ xử lý';
};

// Ánh xạ nhóm xung đột ý kiến
export const CONFLICT_GROUP_LABELS: Record<string, string> = {
  NHOM_A_KINH_PHI: 'Nhóm ý kiến về định mức kinh phí',
  NHOM_B_TIEN_DO: 'Nhóm ý kiến về lộ trình thực hiện',
  NHOM_C_PHAN_CAP: 'Nhóm ý kiến về phân cấp thẩm quyền',
};

export const getConflictGroupLabel = (group?: string | null): string => {
  if (!group) return '';
  const upper = group.trim().toUpperCase();
  if (CONFLICT_GROUP_LABELS[upper]) return CONFLICT_GROUP_LABELS[upper];
  if (!/^[A-Z0-9_]+$/.test(group.trim())) return group.trim();
  return 'Nhóm ý kiến trái chiều cần phân xử';
};

// Ánh xạ quyết định phân xử của Lãnh đạo
export const LEADER_DECISION_LABELS: Record<string, string> = {
  APPROVED_THIS: 'Đồng ý phương án này',
  REJECTED_THIS: 'Không chọn phương án này',
};

export const getLeaderDecisionLabel = (dec?: string | null): string => {
  if (!dec) return '';
  return LEADER_DECISION_LABELS[dec.toUpperCase()] || 'Đã cho ý kiến chỉ đạo';
};

// Ánh xạ mã quy tắc kiểm tra thể thức Hướng dẫn 05-HD/VPTW
export const COMPLIANCE_RULE_LABELS: Record<string, string> = {
  LINT_AUTH_01: 'Quy tắc thẩm quyền ký (Quy định 399-QĐ/TW)',
  LINT_FMT_01: 'Quy tắc Tiêu ngữ Đảng (Hướng dẫn 05-HD/VPTW)',
  LINT_FMT_02: 'Quy tắc Tên cơ quan ban hành',
  LINT_FMT_03: 'Quy tắc Số và ký hiệu văn bản',
  LINT_FMT_04: 'Quy tắc Căn cứ ban hành văn bản',
  LINT_FMT_05: 'Quy tắc Viện dẫn Điều lệ Đảng',
  LINT_FMT_06: 'Quy tắc Nơi nhận văn bản',
};

export const getComplianceRuleLabel = (ruleId?: string | null): string => {
  if (!ruleId) return 'Quy chuẩn thể thức văn bản Đảng';
  return COMPLIANCE_RULE_LABELS[ruleId.toUpperCase()] || 'Quy chuẩn thể thức Hướng dẫn 05-HD/VPTW';
};

export const sanitizeComplianceMessage = (msg?: string | null): string => {
  if (!msg) return '';
  let result = msg;
  Object.entries(DOCUMENT_TYPE_LABELS).forEach(([code, label]) => {
    result = result.replace(new RegExp(`'${code}'`, 'g'), `'${label}'`);
    result = result.replace(new RegExp(`\\b${code}\\b`, 'g'), label);
  });
  return result;
};

// Ánh xạ toàn bộ mã hành động trong Lịch sử xử lý (Audit Log)
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE_TASK: 'Khởi tạo hồ sơ dự thảo mới',
  UPDATE_TASK: 'Cập nhật thông tin hồ sơ dự thảo',
  ADD_MEMBER: 'Bổ sung thành viên Ban soạn thảo',
  REMOVE_MEMBER: 'Điều chỉnh nhân sự Ban soạn thảo',
  UPDATE_OUTLINE: 'Cập nhật cấu trúc khung đề cương, phân quyền',
  SUBMIT_OUTLINE: 'Trình Lãnh đạo phê duyệt khung đề cương',
  APPROVE_OUTLINE: 'Phê duyệt khung đề cương dự thảo',
  RETURN_OUTLINE: 'Yêu cầu chỉnh sửa lại khung đề cương',
  REOPEN_OUTLINE: 'Mở khóa đề cương để điều chỉnh bổ sung',
  START_DRAFTING: 'Khởi tạo trang văn bản và bắt đầu soạn thảo',
  ACQUIRE_LOCK: 'Mở phiên biên tập nội dung đề mục',
  RELEASE_LOCK: 'Hoàn tất phiên biên tập đề mục',
  FORCE_RELEASE_LOCK: 'Giải phóng phiên biên tập đề mục',
  UPDATE_SECTION: 'Lưu cập nhật nội dung soạn thảo đề mục',
  SUBMIT_V1: 'Trình Lãnh đạo duyệt phát hành dự thảo lấy ý kiến',
  RELEASE_V1: 'Phê duyệt phát hành dự thảo lấy ý kiến phản biện',
  RETURN_V1: 'Yêu cầu hoàn thiện lại nội dung dự thảo',
  CREATE_COMMENT: 'Gửi ý kiến góp ý phản biện vào dự thảo',
  RESOLVE_COMMENT: 'Xác nhận đã tiếp thu xử lý ý kiến góp ý',
  GENERATE_COPILOT: 'Sử dụng Trợ lý AI phân tích & gợi ý tiếp thu',
  DECIDE_COPILOT: 'Phê duyệt phương án tiếp thu từ Trợ lý AI',
  CLOSE_FEEDBACK: 'Kết thúc kỳ lấy ý kiến, tổng hợp bảng giải trình',
  EXTEND_FEEDBACK: 'Gia hạn thời gian lấy ý kiến phản biện',
  RESOLVE_FEEDBACK: 'Cập nhật phương án tiếp thu - giải trình',
  ADJUDICATE_CONFLICT: 'Lãnh đạo cho ý kiến phân xử nội dung còn khác nhau',
  SYNC_V2: 'Đồng bộ nội dung tiếp thu vào bản dự thảo hoàn thiện',
  RETURN_V2: 'Yêu cầu chỉnh sửa lại bản hoàn thiện',
  REQUEST_REDRAFT: 'Yêu cầu tiếp thu chỉnh sửa lại dự thảo',
  SIGN_PACKAGE: 'Ký số xác thực và đóng gói hoàn thiện bộ hồ sơ',
  SIGN_AND_FINALIZE: 'Ký số xác thực và đóng gói hoàn thiện bộ hồ sơ',
  CREATE_USER: 'Cấp phát tài khoản cán bộ mới',
  UPDATE_USER: 'Cập nhật thông tin tài khoản cán bộ',
};

export const getAuditActionLabel = (action?: string | null): string => {
  if (!action) return 'Thao tác nghiệp vụ trên hồ sơ';
  const upper = action.trim().toUpperCase();
  if (AUDIT_ACTION_LABELS[upper]) return AUDIT_ACTION_LABELS[upper];
  if (ACTION_LABELS[upper]) return ACTION_LABELS[upper];
  if (!/^[A-Z0-9_]+$/.test(action.trim())) return action.trim();
  return 'Cập nhật tiến trình xử lý hồ sơ';
};

export const formatAuditDetail = (detail?: Record<string, any> | null): string => {
  if (!detail || typeof detail !== 'object') return '';
  const parts: string[] = [];

  if (detail.workflow_state) {
    parts.push(`Trạng thái: ${getWorkflowStateLabel(detail.workflow_state)}`);
  }
  if (detail.pending_gate && detail.pending_gate !== 'NONE') {
    parts.push(`Khâu duyệt: ${getPendingGateLabel(detail.pending_gate)}`);
  }
  if (detail.resolution) {
    parts.push(`Phương án: ${getResolutionLabel(detail.resolution)}`);
  }
  if (detail.decision) {
    parts.push(`Quyết định: ${getLeaderDecisionLabel(detail.decision) || getResolutionLabel(detail.decision)}`);
  }
  if (typeof detail.applied_count === 'number') {
    parts.push(`Đã đồng bộ ${detail.applied_count} nội dung tiếp thu`);
  }
  if (typeof detail.score === 'number') {
    parts.push(`Điểm thể thức: ${detail.score}/100`);
  }
  if (detail.note) {
    parts.push(`Ý kiến chỉ đạo: "${detail.note}"`);
  }
  if (detail.title) {
    parts.push(`Nội dung: ${formatCleanTitle(String(detail.title))}`);
  }

  return parts.join(' • ');
};
