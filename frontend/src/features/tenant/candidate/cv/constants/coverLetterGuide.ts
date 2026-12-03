import type { Locale } from "@/i18n";

export interface CoverLetterSection {
  id: string;
  label: string;
}

export interface CoverLetterPart {
  step: string;
  title: string;
  summary: string;
  tip: string;
  example: string;
}

export interface CoverLetterTemplateItem {
  id: string;
  badge: string;
  title: string;
  bestFor: string;
  content: string;
}

export interface CoverLetterSource {
  id: string;
  name: string;
  note: string;
}

export interface CoverLetterGuideCopy {
  breadcrumbHome: string;
  breadcrumbCurrent: string;
  badge: string;
  title: string;
  subtitle: string;
  viewTemplatesBtn: string;
  manageCvBtn: string;
  tocAria: string;
  tocTitle: string;
  stats: Array<{ value: string; label: string }>;
  sections: CoverLetterSection[];
  structureHeading: string;
  structureIntro: string;
  parts: CoverLetterPart[];
  exampleLabel: string;
  tipLabel: string;
  templatesHeading: string;
  templatesIntro: string;
  copyBtn: string;
  copiedToast: string;
  templates: CoverLetterTemplateItem[];
  dosDontsHeading: string;
  dosHeading: string;
  dontsHeading: string;
  dos: string[];
  donts: string[];
  formattingHeading: string;
  formattingRules: Array<{ label: string; detail: string }>;
  checklistHeading: string;
  checklist: string[];
  sourcesHeading: string;
  sources: CoverLetterSource[];
}

const VI_COPY: CoverLetterGuideCopy = {
  breadcrumbHome: "Trang chủ",
  breadcrumbCurrent: "Hướng dẫn viết Cover Letter",
  badge: "Cẩm nang viết thư ứng tuyển",
  title: "Cách viết Cover Letter chuẩn & thu hút nhà tuyển dụng",
  subtitle:
    "Tổng hợp cấu trúc 1 trang, cách mở đầu gây chú ý, liên kết thành tích bằng số liệu và các mẫu Cover Letter thực tế theo chuẩn hướng nghiệp đại học.",
  viewTemplatesBtn: "Xem mẫu Cover Letter",
  manageCvBtn: "Quản lý CV của tôi",
  tocAria: "Mục lục hướng dẫn viết Cover Letter",
  tocTitle: "Nội dung chính",
  stats: [
    { value: "1 trang", label: "Độ dài tối đa nên giữ gọn trong 250–400 từ" },
    { value: "3–5 đoạn", label: "Cấu trúc chuẩn: Mở đầu, Giá trị, Kết nối, Kết thúc" },
    { value: "10–12pt", label: "Cỡ chữ chuẩn, xuất PDF đồng bộ font với CV" },
  ],
  sections: [
    { id: "structure", label: "Cấu trúc chuẩn 1 trang" },
    { id: "templates", label: "Mẫu Cover Letter tham khảo" },
    { id: "principles", label: "Nên làm & cần tránh" },
    { id: "formatting", label: "Quy chuẩn trình bày" },
    { id: "checklist", label: "Checklist trước khi gửi" },
    { id: "sources", label: "Nguồn tham khảo" },
  ],
  structureHeading: "1. Cấu trúc chuẩn 1 trang (3–5 đoạn)",
  structureIntro:
    "Một Cover Letter hiệu quả không lặp lại nguyên văn CV mà giải thích lý do bạn phù hợp với đúng vị trí và doanh nghiệp đó.",
  exampleLabel: "Ví dụ minh họa",
  tipLabel: "Mẹo viết",
  parts: [
    {
      step: "01",
      title: "Tiêu đề & Lời chào cá nhân hóa",
      summary: "Ghi rõ thông tin liên hệ khớp với CV và chào đích danh người phụ trách tuyển dụng nếu tìm được tên.",
      tip: "Tránh mở đầu chung chung kiểu \"To Whom It May Concern\" hoặc \"Kính gửi Quý công ty\" khi JD hoặc LinkedIn có tên Hiring Manager / HR.",
      example: "Kính gửi Anh/Chị Minh Anh — Trưởng phòng Tuyển dụng TechCorp,",
    },
    {
      step: "02",
      title: "Đoạn mở đầu (Opening Hook)",
      summary: "Nêu rõ vị trí ứng tuyển, nguồn biết tin và một thành tích nổi bật hoặc lý do mạnh mẽ khiến bạn hứng thú với vai trò này.",
      tip: "Đi thẳng vào giá trị thay vì viết sáo rỗng \"Tôi viết thư này để ứng tuyển...\".",
      example:
        "Với hơn 3 năm kinh nghiệm tối ưu hệ thống Backend Java và xử lý lưu lượng cao, tôi rất hào hứng ứng tuyển vị trí Senior Backend Engineer tại TechCorp. Tại dự án gần nhất, tôi đã giúp giảm 38% thời gian phản hồi API thanh toán cho hơn 200.000 người dùng hoạt động hằng ngày.",
    },
    {
      step: "03",
      title: "Thân bài — Chứng minh giá trị (1–2 đoạn)",
      summary: "Chọn 2–3 yêu cầu cốt lõi từ JD và chứng minh bằng kết quả cụ thể có số liệu thay vì liệt kê lại toàn bộ CV.",
      tip: "Tập trung vào bài toán bạn có thể giải quyết cho doanh nghiệp, không chỉ nói về điều bạn muốn học.",
      example:
        "Trong vai trò hiện tại ở ABC Software, tôi trực tiếp thiết kế kiến trúc microservice với Spring Boot, Redis và RabbitMQ, giúp rút ngắn thời gian xử lý đơn hàng đồng bộ từ 1,8 giây xuống còn 320ms. Kinh nghiệm này phù hợp trực tiếp với bài toán mở rộng hệ thống tuyển dụng đa tenant mà TechCorp đang triển khai.",
    },
    {
      step: "04",
      title: "Kết nối văn hóa & lý do chọn công ty",
      summary: "Thể hiện bạn đã tìm hiểu sản phẩm, định hướng kỹ thuật hoặc giá trị cốt lõi của doanh nghiệp.",
      tip: "Nhắc đến một sản phẩm, bài viết kỹ thuật hoặc cột mốc thực tế của công ty để tạo khác biệt với thư mẫu đại trà.",
      example:
        "Tôi đặc biệt ấn tượng với định hướng ứng dụng AI minh bạch trong đánh giá ứng viên của TechCorp và mong muốn đóng góp vào nền tảng xử lý dữ liệu thời gian thực của đội ngũ.",
    },
    {
      step: "05",
      title: "Kết thúc & Lời kêu gọi hành động (CTA)",
      summary: "Cảm ơn nhà tuyển dụng, nhắc đến CV đính kèm và đề nghị một buổi trao đổi hoặc phỏng vấn.",
      tip: "Giữ giọng điệu tự tin, lịch sự và ngắn gọn.",
      example:
        "Tôi đã đính kèm CV chi tiết để Anh/Chị tham khảo. Rất mong có cơ hội trao đổi thêm trong một buổi phỏng vấn về cách tôi có thể đóng góp cho mục tiêu năm nay của TechCorp. Trân trọng, Nguyễn Văn A.",
    },
  ],
  templatesHeading: "2. Mẫu Cover Letter tham khảo",
  templatesIntro: "Sao chép cấu trúc bên dưới và thay thế các phần trong ngoặc vuông [ ] bằng số liệu và trải nghiệm thực tế của bạn.",
  copyBtn: "Sao chép mẫu",
  copiedToast: "Đã sao chép mẫu Cover Letter vào bộ nhớ tạm.",
  templates: [
    {
      id: "experienced",
      badge: "Có kinh nghiệm",
      title: "Mẫu cho ứng viên đã đi làm (Tập trung kết quả)",
      bestFor: "Phù hợp vị trí Junior–Senior cần nhấn mạnh số liệu đóng góp và giải quyết bài toán thực tế.",
      content: `Kính gửi [Tên Anh/Chị HR hoặc Quản lý tuyển dụng],

Với [Số năm] năm kinh nghiệm trong lĩnh vực [Chuyên ngành/Kỹ năng chính], tôi rất quan tâm đến vị trí [Tên vị trí] tại [Tên công ty]. Trong vai trò gần nhất tại [Công ty cũ], tôi đã [thành tích nổi bật kèm số liệu cụ thể, ví dụ: tối ưu hiệu năng truy vấn giúp giảm 40% độ trễ hệ thống].

Qua mô tả công việc, tôi nhận thấy [Tên công ty] đang tìm kiếm nhân sự có thế mạnh về [Kỹ năng 1 trong JD] và [Kỹ năng 2 trong JD]. Tại [Công ty cũ], tôi đã trực tiếp [mô tả ngắn 1–2 dự án hoặc kết quả đo lường được liên quan trực tiếp đến 2 kỹ năng này].

Tôi đặc biệt ấn tượng với [sản phẩm / dự án / giá trị văn hóa cụ thể của công ty], và tin rằng nền tảng kỹ thuật cùng tư duy giải quyết vấn đề của mình sẽ giúp đội ngũ [Tên phòng ban/team] đạt được mục tiêu sắp tới.

Tôi đã đính kèm CV để Anh/Chị tiện xem xét. Rất mong có cơ hội trao đổi chi tiết hơn với Anh/Chị trong buổi phỏng vấn.

Trân trọng,
[Họ và tên]
[Số điện thoại] · [Email] · [LinkedIn/GitHub]`,
    },
    {
      id: "fresher",
      badge: "Fresher / Thực tập",
      title: "Mẫu cho Sinh viên mới tốt nghiệp / Thực tập sinh",
      bestFor: "Phù hợp khi chưa có nhiều năm đi làm, tận dụng đồ án, thực tập và tốc độ học hỏi.",
      content: `Kính gửi [Tên Anh/Chị HR hoặc Bộ phận Tuyển dụng],

Tôi là [Họ và tên], sinh viên năm cuối / vừa tốt nghiệp chuyên ngành [Ngành học] tại [Tên trường]. Tôi rất mong muốn ứng tuyển vị trí [Tên vị trí] tại [Tên công ty] — nơi tôi có thể vận dụng nền tảng về [Kỹ năng chính] để đóng góp vào các sản phẩm thực tế.

Trong quá trình học tập và thực hiện đồ án [Tên đồ án/dự án], tôi đã đảm nhận vai trò [Vai trò trong nhóm] và xây dựng [mô tả ngắn sản phẩm, công nghệ sử dụng và kết quả đạt được]. Bên cạnh đó, quá trình thực tập/làm việc nhóm giúp tôi rèn luyện khả năng [kỹ năng mềm hoặc quy trình như Git, Agile, viết test] và nhanh chóng thích nghi với yêu cầu mới.

Tôi theo dõi [Tên công ty] qua [sản phẩm/chương trình tuyển dụng] và rất hào hứng trước cơ hội được học hỏi từ đội ngũ kỹ sư giàu kinh nghiệm tại đây.

Cảm ơn Anh/Chị đã dành thời gian xem xét hồ sơ và CV đính kèm của tôi. Tôi rất mong nhận được phản hồi và cơ hội tham gia phỏng vấn.

Trân trọng,
[Họ và tên]
[Số điện thoại] · [Email] · [GitHub/Portfolio]`,
    },
    {
      id: "career-switch",
      badge: "Chuyển hướng",
      title: "Mẫu cho ứng viên chuyển ngành / chuyển vai trò",
      bestFor: "Phù hợp khi cần kết nối kỹ năng chuyển giao (transferable skills) từ ngành cũ sang vị trí mới.",
      content: `Kính gửi [Tên Anh/Chị HR hoặc Quản lý tuyển dụng],

Sau [Số năm] năm làm việc trong lĩnh vực [Lĩnh vực trước đây], tôi viết thư này để ứng tuyển vị trí [Tên vị trí mới] tại [Tên công ty]. Quá trình chuyển hướng sang [Lĩnh vực mới] của tôi được xây dựng trên nền tảng [kỹ năng chuyển giao như phân tích dữ liệu, giao tiếp khách hàng, quản lý tiến độ] kết hợp với việc hoàn thành [chứng chỉ / dự án thực hành].

Cụ thể, tại [Công ty cũ], tôi đã [thành tích thể hiện kỹ năng chuyển giao]. Khi thực hiện dự án cá nhân về [Tên dự án mới], tôi đã áp dụng [công cụ/công nghệ của vị trí mới] để [kết quả đạt được].

Tôi đánh giá cao môi trường làm việc tại [Tên công ty] và tin rằng góc nhìn đa ngành cùng sự chuẩn bị nghiêm túc của mình sẽ mang lại giá trị thiết thực cho vị trí [Tên vị trí mới].

Rất mong có cơ hội trao đổi thêm với Anh/Chị qua một buổi phỏng vấn. Xin cảm ơn Anh/Chị đã xem xét hồ sơ.

Trân trọng,
[Họ và tên]
[Số điện thoại] · [Email] · [Portfolio]`,
    },
  ],
  dosDontsHeading: "3. Nguyên tắc vàng & Lỗi cần tránh",
  dosHeading: "Nên làm",
  dontsHeading: "Cần tránh",
  dos: [
    "Cá nhân hóa cho từng công việc: điều chỉnh từ khóa và ví dụ khớp với đúng JD đang ứng tuyển.",
    "Dùng số liệu hoặc kết quả cụ thể (%, thời gian tiết kiệm, quy mô người dùng) để chứng minh năng lực.",
    "Nếu dùng AI hỗ trợ lên dàn ý, hãy tự viết lại giọng văn tự nhiên và kiểm chứng mọi chi tiết.",
    "Tập trung vào giá trị bạn mang lại cho doanh nghiệp thay vì chỉ kể mong muốn cá nhân.",
  ],
  donts: [
    "Gửi cùng một bức thư chung chung cho hàng loạt công ty mà không đổi tên hay nội dung.",
    "Chép lại toàn bộ gạch đầu dòng từ CV sang dạng đoạn văn dài dòng.",
    "Viết quá 1 trang A4 hoặc lan man về thông tin không liên quan đến vị trí.",
    "Sai tên công ty, sai tên người nhận hoặc sai chính tả ở đoạn mở đầu.",
  ],
  formattingHeading: "4. Quy chuẩn trình bày",
  formattingRules: [
    { label: "Font & cỡ chữ", detail: "Dùng font sạch dễ đọc (Inter, Arial, Calibri) cỡ 10–12pt, đồng bộ với CV." },
    { label: "Căn lề & khoảng trắng", detail: "Đặt lề 0.5–1 inch (1.27–2.54cm), giãn dòng 1.15–1.3 để HR dễ đọc lướt." },
    { label: "Định dạng gửi", detail: "Xuất file PDF (trừ khi hệ thống yêu cầu dán trực tiếp văn bản) để không vỡ bố cục." },
  ],
  checklistHeading: "5. Checklist nhanh trước khi gửi",
  checklist: [
    "Đã kiểm tra đúng tên công ty, tên vị trí và tên người nhận (nếu có).",
    "Độ dài gọn trong 1 trang (khoảng 250–400 từ, 3–5 đoạn).",
    "Có ít nhất 1–2 thành tích hoặc dự án gắn với số liệu cụ thể khớp JD.",
    "Không mắc lỗi chính tả, ngữ pháp và có lời kêu gọi phỏng vấn rõ ràng ở cuối thư.",
  ],
  sourcesHeading: "6. Nguồn tham khảo uy tín",
  sources: [
    { id: "umich", name: "University of Michigan Career Center", note: "Cấu trúc thư ứng tuyển, định dạng 10–12pt, lề chuẩn và cách dùng AI có kiểm soát." },
    { id: "oxford", name: "University of Oxford Careers Service", note: "Cách mở đầu thu hút và liên kết động lực ứng tuyển với doanh nghiệp." },
    { id: "unimelb", name: "University of Melbourne Careers", note: "Tập trung vào giá trị đóng góp cho nhà tuyển dụng và lời kết kêu gọi hành động." },
    { id: "ukgov", name: "UK Civil Service Careers", note: "Cấu trúc 3–5 đoạn và chứng minh năng lực theo tiêu chí công việc." },
    { id: "youthcentral", name: "YouthCentral (Victoria State Gov)", note: "Nguyên tắc cá nhân hóa từng thư và tránh lỗi sao chép đại trà." },
  ],
};

const EN_COPY: CoverLetterGuideCopy = {
  breadcrumbHome: "Home",
  breadcrumbCurrent: "Cover Letter Guide",
  badge: "Application Writing Guide",
  title: "How to write a clear, compelling Cover Letter",
  subtitle:
    "A practical 1-page structure, strong opening hooks, measurable impact examples, and ready-to-adapt templates grounded in university career-center standards.",
  viewTemplatesBtn: "View Cover Letter templates",
  manageCvBtn: "Manage my CVs",
  tocAria: "Cover Letter guide contents",
  tocTitle: "On this page",
  stats: [
    { value: "1 page", label: "Keep it concise at roughly 250–400 words" },
    { value: "3–5 paragraphs", label: "Standard flow: Hook, Value, Fit, Close" },
    { value: "10–12pt", label: "Clean typography matching your CV PDF" },
  ],
  sections: [
    { id: "structure", label: "1-page structure" },
    { id: "templates", label: "Reference templates" },
    { id: "principles", label: "Do's & Don'ts" },
    { id: "formatting", label: "Formatting rules" },
    { id: "checklist", label: "Pre-send checklist" },
    { id: "sources", label: "Sources" },
  ],
  structureHeading: "1. Standard 1-page structure (3–5 paragraphs)",
  structureIntro:
    "A strong cover letter complements your CV by connecting your measurable achievements directly to the employer's goals.",
  exampleLabel: "Example",
  tipLabel: "Tip",
  parts: [
    {
      step: "01",
      title: "Header & Personalized Salutation",
      summary: "Match your contact header to your CV and address the hiring manager by name when available.",
      tip: "Avoid generic greetings like \"To Whom It May Concern\" if the recruiter or hiring manager name is listed.",
      example: "Dear Ms. Davis,",
    },
    {
      step: "02",
      title: "The Opening Hook",
      summary: "State the role you are applying for and lead with a standout metric or relevant accomplishment.",
      tip: "Skip clichés like \"I am writing to apply...\" and open with immediate relevance.",
      example:
        "As a Backend Engineer with 4+ years of experience scaling Java microservices, I was excited to see the Senior Backend opening at TechCorp. After reducing payment API latency by 38% for 200k daily active users, I am eager to bring that same reliability focus to your platform team.",
    },
    {
      step: "03",
      title: "Body — Value Proposition (1–2 paragraphs)",
      summary: "Pick 2–3 core requirements from the job description and back them up with concrete outcomes.",
      tip: "Focus on the problems you can solve for the company rather than what you hope to get out of the role.",
      example:
        "At my current company, I led the migration of synchronous order processing to Spring Boot, Redis, and RabbitMQ, cutting average processing time from 1.8s to 320ms. This directly aligns with TechCorp's roadmap to scale multi-tenant hiring workflows.",
    },
    {
      step: "04",
      title: "Company Connection & Cultural Fit",
      summary: "Show genuine research by referencing a product, engineering blog post, or company mission.",
      tip: "A specific detail proves your letter is tailored rather than mass-sent.",
      example:
        "I have followed TechCorp's commitment to transparent AI assessment tooling and would love to contribute to a team that prioritizes measurable fairness.",
    },
    {
      step: "05",
      title: "Closing & Call to Action",
      summary: "Thank the reader, reference your attached CV, and invite a conversation.",
      tip: "Keep it polite, confident, and brief.",
      example:
        "Thank you for your time and consideration. I have attached my CV and would welcome the opportunity to discuss how my background aligns with TechCorp's goals. Sincerely, Alex Nguyen.",
    },
  ],
  templatesHeading: "2. Reference Cover Letter templates",
  templatesIntro: "Copy a structure below and replace every [bracketed] placeholder with your own metrics and specifics.",
  copyBtn: "Copy template",
  copiedToast: "Cover Letter template copied to clipboard.",
  templates: [
    {
      id: "experienced",
      badge: "Experienced",
      title: "Mid / Senior Professional (Impact-focused)",
      bestFor: "Best when you have measurable work outcomes that map directly to the job description.",
      content: `Dear [Hiring Manager Name],

With [X] years of experience in [Core Domain], I am excited to apply for the [Job Title] position at [Company Name]. In my current role at [Current Company], I [headline achievement with metric, e.g., reduced query latency by 40% across core services].

From the job description, I noticed [Company Name] is prioritizing [Skill 1] and [Skill 2]. At [Current Company], I [1–2 concise sentences describing a project and measurable outcome tied to those skills].

I admire [specific product, initiative, or engineering value at Company Name] and would love to bring my hands-on experience to your [Team Name] team.

Thank you for your time and consideration. My CV is attached, and I look forward to the possibility of speaking with you soon.

Sincerely,
[Your Name]
[Phone] · [Email] · [LinkedIn/GitHub]`,
    },
    {
      id: "fresher",
      badge: "Graduate / Intern",
      title: "Entry-level / Internship (Projects & Potential)",
      bestFor: "Best for students or recent graduates highlighting capstone projects, internships, and fast learning.",
      content: `Dear [Hiring Manager Name],

I am a [final-year student / recent graduate] in [Major] at [University], writing to apply for the [Job Title] role at [Company Name].

During my [capstone project / internship] on [Project Name], I served as [Role] and built [brief description of what you built, tech stack, and measurable result]. Working in an agile team also strengthened my habits around [Git workflow, code reviews, automated testing].

I have been following [Company Name]'s work on [Product/Initiative] and am eager to contribute my energy and foundational skills while learning from your team.

Thank you for reviewing my attached CV. I would welcome the chance to discuss my fit in an interview.

Sincerely,
[Your Name]
[Phone] · [Email] · [GitHub/Portfolio]`,
    },
    {
      id: "career-switch",
      badge: "Career Switch",
      title: "Career Changer (Transferable Skills)",
      bestFor: "Best when bridging experience from a previous field into a new role.",
      content: `Dear [Hiring Manager Name],

After [X] years in [Previous Field], I am applying for the [Target Role] at [Company Name]. My transition is built on transferable strengths in [e.g., stakeholder communication, structured analysis] paired with hands-on projects in [Target Skills].

In my previous role at [Previous Company], I [achievement demonstrating transferable skill]. More recently, I completed [project or certification] using [tools/stack] to [measurable outcome].

I am drawn to [Company Name]'s [value/product] and believe my cross-functional perspective will add immediate value to your team.

Thank you for your consideration. I look forward to discussing my application with you.

Sincerely,
[Your Name]
[Phone] · [Email] · [Portfolio]`,
    },
  ],
  dosDontsHeading: "3. Key Do's & Don'ts",
  dosHeading: "Do",
  dontsHeading: "Don't",
  dos: [
    "Tailor every letter to the specific role and company.",
    "Back claims with concrete numbers (%, time saved, user scale).",
    "If using AI to brainstorm an outline, rewrite it in your authentic voice and verify every detail.",
    "Focus on what you can deliver for the employer, not just what you want to learn.",
  ],
  donts: [
    "Send a generic copy-paste template across multiple companies.",
    "Repeat your entire CV bullet-by-bullet in paragraph form.",
    "Exceed one single page.",
    "Misspell the company name, hiring manager's name, or role title.",
  ],
  formattingHeading: "4. Formatting basics",
  formattingRules: [
    { label: "Font & size", detail: "Use a clean 10–12pt font (Inter, Arial, Calibri) matching your CV." },
    { label: "Margins", detail: "Keep 0.5–1 inch margins with comfortable line spacing." },
    { label: "File format", detail: "Export as PDF unless the application form asks for plain text." },
  ],
  checklistHeading: "5. Pre-send checklist",
  checklist: [
    "Company name, role title, and recipient name are spelled accurately.",
    "Fits comfortably on 1 page (250–400 words, 3–5 paragraphs).",
    "Includes 1–2 measurable examples directly tied to the job description.",
    "Proofread for grammar and ends with a clear interview call to action.",
  ],
  sourcesHeading: "6. Reference sources",
  sources: [
    { id: "umich", name: "University of Michigan Career Center", note: "Cover letter structure, 10–12pt formatting, margins, and responsible AI drafting." },
    { id: "oxford", name: "University of Oxford Careers Service", note: "Opening hooks and connecting motivation to the organization." },
    { id: "unimelb", name: "University of Melbourne Careers", note: "Employer-value focus and closing calls to action." },
    { id: "ukgov", name: "UK Civil Service Careers", note: "3–5 paragraph structure aligned with role criteria." },
    { id: "youthcentral", name: "YouthCentral (Victoria State Gov)", note: "Tailoring every application and avoiding generic templates." },
  ],
};

const JA_COPY: CoverLetterGuideCopy = {
  ...EN_COPY,
  breadcrumbHome: "ホーム",
  breadcrumbCurrent: "カバーレター作成ガイド",
  badge: "応募書類ガイド",
  title: "採用担当者に伝わるカバーレターの書き方",
  subtitle: "A4 1ページ（3〜5段落）の基本構成、具体的な成果の示し方、すぐ使えるテンプレートをまとめました。",
  viewTemplatesBtn: "テンプレートを見る",
  manageCvBtn: "CV管理へ",
  tocAria: "カバーレターガイド目次",
  tocTitle: "目次",
  copyBtn: "テンプレートをコピー",
  copiedToast: "カバーレターのテンプレートをコピーしました。",
};

export function getCoverLetterGuideCopy(locale: Locale): CoverLetterGuideCopy {
  if (locale === "vi") return VI_COPY;
  if (locale === "ja") return JA_COPY;
  return EN_COPY;
}

