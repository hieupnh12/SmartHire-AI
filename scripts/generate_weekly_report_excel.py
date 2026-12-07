import sys
from pathlib import Path
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# Add scripts directory to path to import weeks_data
sys.path.append(str(Path(__file__).resolve().parent))
from generate_weekly_report_csv import weeks_data

# Color palette (Modern Enterprise Blue / Slate)
FONT_FAMILY = "Segoe UI"

FONT_MAIN_TITLE = Font(name=FONT_FAMILY, size=14, bold=True, color="FFFFFF")
FONT_SECTION = Font(name=FONT_FAMILY, size=11, bold=True, color="FFFFFF")
FONT_HEADER = Font(name=FONT_FAMILY, size=10, bold=True, color="0F172A")
FONT_LABEL = Font(name=FONT_FAMILY, size=10, bold=True, color="1E293B")
FONT_DATA = Font(name=FONT_FAMILY, size=10, color="0F172A")
FONT_BADGE = Font(name=FONT_FAMILY, size=10, bold=True)

FILL_MAIN_TITLE = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid") # Dark Navy
FILL_SECTION = PatternFill(start_color="2563EB", end_color="2563EB", fill_type="solid")    # Royal Blue
FILL_HEADER = PatternFill(start_color="DBEAFE", end_color="DBEAFE", fill_type="solid")     # Soft Blue
FILL_LABEL = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")      # Slate 100
FILL_ZEBRA = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")      # Slate 50

# Status Badge Fills & Fonts
FILL_COMPLETED = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")  # Green 100
FONT_COMPLETED = Font(name=FONT_FAMILY, size=10, bold=True, color="166534")                # Green 800

FILL_RESOLVED = PatternFill(start_color="E0F2FE", end_color="E0F2FE", fill_type="solid")   # Sky 100
FONT_RESOLVED = Font(name=FONT_FAMILY, size=10, bold=True, color="0369A1")                 # Sky 800

FILL_IN_PROGRESS = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")# Amber 100
FONT_IN_PROGRESS = Font(name=FONT_FAMILY, size=10, bold=True, color="92400E")              # Amber 800

BORDER_SIDE_THIN = Side(style="thin", color="CBD5E1")
BORDER_THIN = Border(left=BORDER_SIDE_THIN, right=BORDER_SIDE_THIN, top=BORDER_SIDE_THIN, bottom=BORDER_SIDE_THIN)

BORDER_SIDE_MEDIUM = Side(style="medium", color="1E3A8A")
BORDER_BOTTOM_MEDIUM = Border(left=BORDER_SIDE_THIN, right=BORDER_SIDE_THIN, top=BORDER_SIDE_THIN, bottom=BORDER_SIDE_MEDIUM)

ALIGN_LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
ALIGN_CENTER = Alignment(horizontal="center", vertical="center")
ALIGN_RIGHT = Alignment(horizontal="right", vertical="center")

def apply_row_style(ws, row_idx, font=None, fill=None, alignment=None, border=None, col_start=1, col_end=5):
    for col in range(col_start, col_end + 1):
        cell = ws.cell(row=row_idx, column=col)
        if font: cell.font = font
        if fill: cell.fill = fill
        if alignment: cell.alignment = alignment
        if border: cell.border = border

def write_week_report(ws, start_row, week, week_num=None):
    r = start_row

    # 1. Title Banner
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    title_text = f"PROJECT WEEKLY REPORT — WEEK {week_num}" if week_num else "PROJECT REPORT"
    ws.cell(row=r, column=1, value=title_text)
    apply_row_style(ws, r, font=FONT_MAIN_TITLE, fill=FILL_MAIN_TITLE, alignment=ALIGN_CENTER)
    ws.row_dimensions[r].height = 28
    r += 1

    # 2. Group info
    ws.cell(row=r, column=1, value="Group")
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5)
    ws.cell(row=r, column=2, value="SmartHire-AI")
    apply_row_style(ws, r, font=FONT_LABEL, fill=FILL_LABEL, alignment=ALIGN_LEFT, border=BORDER_THIN)
    ws.cell(row=r, column=1).alignment = ALIGN_CENTER
    ws.row_dimensions[r].height = 20
    r += 1

    # 3. Week date range
    ws.cell(row=r, column=1, value="Week")
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5)
    ws.cell(row=r, column=2, value=week["week_range"])
    apply_row_style(ws, r, font=FONT_LABEL, fill=FILL_LABEL, alignment=ALIGN_LEFT, border=BORDER_THIN)
    ws.cell(row=r, column=1).alignment = ALIGN_CENTER
    ws.row_dimensions[r].height = 20
    r += 1

    # Section I: Status Report
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws.cell(row=r, column=1, value="I. Status Report")
    apply_row_style(ws, r, font=FONT_SECTION, fill=FILL_SECTION, alignment=ALIGN_LEFT)
    ws.row_dimensions[r].height = 22
    r += 1

    headers_i = ["#", "Project Task", "In-charge", "Status", "Notes (Work Item in Details)"]
    for c_idx, h in enumerate(headers_i, 1):
        cell = ws.cell(row=r, column=c_idx, value=h)
    apply_row_style(ws, r, font=FONT_HEADER, fill=FILL_HEADER, alignment=ALIGN_CENTER, border=BORDER_BOTTOM_MEDIUM)
    ws.row_dimensions[r].height = 22
    r += 1

    for idx, item in enumerate(week["status_report"]):
        fill = FILL_ZEBRA if idx % 2 == 1 else None
        ws.cell(row=r, column=1, value=int(item[0]))
        ws.cell(row=r, column=2, value=item[1])
        ws.cell(row=r, column=3, value=item[2])
        status_cell = ws.cell(row=r, column=4, value=item[3])
        ws.cell(row=r, column=5, value=item[4])

        apply_row_style(ws, r, font=FONT_DATA, fill=fill, border=BORDER_THIN)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.cell(row=r, column=2).alignment = ALIGN_LEFT
        ws.cell(row=r, column=3).alignment = ALIGN_LEFT
        status_cell.alignment = ALIGN_CENTER
        ws.cell(row=r, column=5).alignment = ALIGN_LEFT

        if item[3] == "Completed":
            status_cell.fill = FILL_COMPLETED
            status_cell.font = FONT_COMPLETED
        elif item[3] == "In Progress":
            status_cell.fill = FILL_IN_PROGRESS
            status_cell.font = FONT_IN_PROGRESS

        ws.row_dimensions[r].height = 36
        r += 1

    r += 1 # Empty spacing row

    # Section II: Project Issues
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws.cell(row=r, column=1, value="II. Project Issues")
    apply_row_style(ws, r, font=FONT_SECTION, fill=FILL_SECTION, alignment=ALIGN_LEFT)
    ws.row_dimensions[r].height = 22
    r += 1

    headers_ii = ["#", "Project Issue", "Owner", "Status", "Notes (Solution, Suggestion, etc.)"]
    for c_idx, h in enumerate(headers_ii, 1):
        ws.cell(row=r, column=c_idx, value=h)
    apply_row_style(ws, r, font=FONT_HEADER, fill=FILL_HEADER, alignment=ALIGN_CENTER, border=BORDER_BOTTOM_MEDIUM)
    ws.row_dimensions[r].height = 22
    r += 1

    for idx, item in enumerate(week["issues"]):
        fill = FILL_ZEBRA if idx % 2 == 1 else None
        ws.cell(row=r, column=1, value=int(item[0]))
        ws.cell(row=r, column=2, value=item[1])
        ws.cell(row=r, column=3, value=item[2])
        status_cell = ws.cell(row=r, column=4, value=item[3])
        ws.cell(row=r, column=5, value=item[4])

        apply_row_style(ws, r, font=FONT_DATA, fill=fill, border=BORDER_THIN)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.cell(row=r, column=2).alignment = ALIGN_LEFT
        ws.cell(row=r, column=3).alignment = ALIGN_LEFT
        status_cell.alignment = ALIGN_CENTER
        ws.cell(row=r, column=5).alignment = ALIGN_LEFT

        if item[3] == "Resolved":
            status_cell.fill = FILL_RESOLVED
            status_cell.font = FONT_RESOLVED
        elif item[3] == "In Progress":
            status_cell.fill = FILL_IN_PROGRESS
            status_cell.font = FONT_IN_PROGRESS

        ws.row_dimensions[r].height = 38
        r += 1

    r += 1 # Empty spacing row

    # Section III: Next Week Plan
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws.cell(row=r, column=1, value="III. Next Week Plan")
    apply_row_style(ws, r, font=FONT_SECTION, fill=FILL_SECTION, alignment=ALIGN_LEFT)
    ws.row_dimensions[r].height = 22
    r += 1

    headers_iii = ["#", "Project Work Item", "In-charge", "Deadline", "Notes (Task Details, etc.)"]
    for c_idx, h in enumerate(headers_iii, 1):
        ws.cell(row=r, column=c_idx, value=h)
    apply_row_style(ws, r, font=FONT_HEADER, fill=FILL_HEADER, alignment=ALIGN_CENTER, border=BORDER_BOTTOM_MEDIUM)
    ws.row_dimensions[r].height = 22
    r += 1

    for idx, item in enumerate(week["next_week_plan"]):
        fill = FILL_ZEBRA if idx % 2 == 1 else None
        ws.cell(row=r, column=1, value=int(item[0]))
        ws.cell(row=r, column=2, value=item[1])
        ws.cell(row=r, column=3, value=item[2])
        ws.cell(row=r, column=4, value=item[3])
        ws.cell(row=r, column=5, value=item[4])

        apply_row_style(ws, r, font=FONT_DATA, fill=fill, border=BORDER_THIN)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.cell(row=r, column=2).alignment = ALIGN_LEFT
        ws.cell(row=r, column=3).alignment = ALIGN_LEFT
        ws.cell(row=r, column=4).alignment = ALIGN_CENTER
        ws.cell(row=r, column=5).alignment = ALIGN_LEFT
        ws.row_dimensions[r].height = 36
        r += 1

    r += 1 # Empty spacing row

    # Section IV: Other Project Masters/Suggestions
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws.cell(row=r, column=1, value="IV. Other Project Masters/Suggestions")
    apply_row_style(ws, r, font=FONT_SECTION, fill=FILL_SECTION, alignment=ALIGN_LEFT)
    ws.row_dimensions[r].height = 22
    r += 1

    headers_iv = ["#", "Project Matter/Suggestions", "Raised By", "Date", "Notes"]
    for c_idx, h in enumerate(headers_iv, 1):
        ws.cell(row=r, column=c_idx, value=h)
    apply_row_style(ws, r, font=FONT_HEADER, fill=FILL_HEADER, alignment=ALIGN_CENTER, border=BORDER_BOTTOM_MEDIUM)
    ws.row_dimensions[r].height = 22
    r += 1

    for idx, item in enumerate(week["suggestions"]):
        fill = FILL_ZEBRA if idx % 2 == 1 else None
        ws.cell(row=r, column=1, value=int(item[0]))
        ws.cell(row=r, column=2, value=item[1])
        ws.cell(row=r, column=3, value=item[2])
        ws.cell(row=r, column=4, value=item[3])
        ws.cell(row=r, column=5, value=item[4])

        apply_row_style(ws, r, font=FONT_DATA, fill=fill, border=BORDER_THIN)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.cell(row=r, column=2).alignment = ALIGN_LEFT
        ws.cell(row=r, column=3).alignment = ALIGN_LEFT
        ws.cell(row=r, column=4).alignment = ALIGN_CENTER
        ws.cell(row=r, column=5).alignment = ALIGN_LEFT
        ws.row_dimensions[r].height = 36
        r += 1

    return r

def set_sheet_column_widths(ws):
    ws.column_dimensions["A"].width = 7
    ws.column_dimensions["B"].width = 46
    ws.column_dimensions["C"].width = 22
    ws.column_dimensions["D"].width = 16
    ws.column_dimensions["E"].width = 65

def build_summary_dashboard(ws):
    ws.views.sheetView[0].showGridLines = True
    ws.column_dimensions["A"].width = 10
    ws.column_dimensions["B"].width = 24
    ws.column_dimensions["C"].width = 14
    ws.column_dimensions["D"].width = 48
    ws.column_dimensions["E"].width = 28
    ws.column_dimensions["F"].width = 18

    r = 1
    # Title
    ws.merge_cells("A1:F1")
    ws.cell(row=1, column=1, value="SMARTHIRE-AI — CAPSTONE PROJECT PROGRESS DASHBOARD")
    apply_row_style(ws, 1, font=FONT_MAIN_TITLE, fill=FILL_MAIN_TITLE, alignment=ALIGN_CENTER, col_start=1, col_end=6)
    ws.row_dimensions[1].height = 30
    r += 1

    # Project metadata
    meta = [
        ("Project Name:", "SmartHire-AI (Enterprise SaaS Multi-Tenant Recruitment Platform)"),
        ("Architecture:", "Separate Database per Tenant (PostgreSQL Master + MySQL Tenant per Enterprise)"),
        ("Core Tech Stack:", "Java 21, Spring Boot 3.3, React 19, RabbitMQ, Redis, Docker, GCP VPS"),
        ("Project Team:", "5 Members (Nguyen Minh Hieu, Nguyen Nhat Sinh, Le Phuc Tien, Le Cong Cuong, Le My Loc)")
    ]
    for label, val in meta:
        ws.cell(row=r, column=1, value=label)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=6)
        ws.cell(row=r, column=2, value=val)
        apply_row_style(ws, r, font=FONT_LABEL, fill=FILL_LABEL, alignment=ALIGN_LEFT, border=BORDER_THIN, col_start=1, col_end=6)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.row_dimensions[r].height = 20
        r += 1

    r += 1 # Spacing

    # Table Header
    headers = ["Week", "Time Range", "Status", "Key Delivered Milestones & Architecture", "Lead In-charge", "Deliverables"]
    for c_idx, h in enumerate(headers, 1):
        ws.cell(row=r, column=c_idx, value=h)
    apply_row_style(ws, r, font=FONT_HEADER, fill=FILL_HEADER, alignment=ALIGN_CENTER, border=BORDER_BOTTOM_MEDIUM, col_start=1, col_end=6)
    ws.row_dimensions[r].height = 26
    r += 1

    summary_rows = [
        ("Week 1", "06/07/2026 - 12/07/2026", "Completed", "Initialize Git repo, analyze hiring problems & assign architectural roles", "Nguyen Minh Hieu, Whole Team", "Git Repo & Plan"),
        ("Week 2", "03/08/2026 - 09/08/2026", "Completed", "Bootstrap Spring Boot 3 + React 19 skeleton, CI/CD GitHub Actions", "Nguyen Minh Hieu", "Skeleton & CI/CD"),
        ("Week 3", "31/08/2026 - 06/09/2026", "Completed", "Core Multi-Tenant Separate DB, Dynamic DataSource, Flyway Dual-Pipeline", "Nguyen Nhat Sinh, Nguyen Minh Hieu", "Multi-Tenant Core"),
        ("Week 4", "07/09/2026 - 13/09/2026", "Completed", "Enterprise UML Diagrams (PlantUML), 4-Layer Package Diagram, DB Schemas", "Nguyen Minh Hieu, Nguyen Nhat Sinh", "UML & DB Schema"),
        ("Week 5", "14/09/2026 - 20/09/2026", "Completed", "Master Landing, Google OAuth Candidate, Company Profile RBAC, GCP VPS Prod", "Nguyen Nhat Sinh, Le Cong Cuong, Le Phuc Tien, Hieu", "Landing & VPS Deploy"),
        ("Week 6", "21/09/2026 - 27/09/2026", "Completed", "Technical Assessment, CV Preview & Storage, RabbitMQ Async Jobs, AI Config", "Le My Loc, Le Phuc Tien, Nguyen Minh Hieu, Sinh", "Assessment v1 & MQ"),
        ("Week 7", "28/09/2026 - 04/10/2026", "Completed", "Assessment v1.5, AI Interview v1.3, SaaS Checkout Platform, Kanban Pipeline", "Le My Loc, Nguyen Nhat Sinh, Le Phuc Tien, Cuong", "Interview v1.3 & Checkout"),
        ("Week 8", "05/10/2026 - 11/10/2026", "Completed", "CV Builder v1.0 & v1.1, Gmail SMTP Notifications, Gemini AI Auto-Grading", "Nguyen Minh Hieu, Le Cong Cuong, Le My Loc", "CV Builder & Auto-Grade"),
        ("Week 9", "12/10/2026 - 18/10/2026", "Completed", "AI Interview v1.65, Decree 13 Contracts, WebSocket Real-time, 500 Unit Tests", "Le My Loc, Nguyen Nhat Sinh, Le Cong Cuong, Hieu", "500 Tests & Contract"),
        ("Week 10", "19/10/2026 - 25/10/2026", "Completed", "GitHub Evidence Code Analysis, Anti-Cheating & Live Proctoring", "Le Phuc Tien, Le My Loc, Le Cong Cuong", "GitHub Analyzer & Proctor"),
        ("Week 11", "26/10/2026 - 01/11/2026", "Completed", "Assessment v1.76 Monaco Code Sandbox (Python/Java/JS), Docker Optimization", "Le My Loc, Le Phuc Tien, Nguyen Minh Hieu", "Code Sandbox & Security"),
        ("Week 12", "02/11/2026 - 08/11/2026", "Completed", "AI Interview Frontend v1.85, Toast Notification System, DB Pool Benchmark", "Le My Loc, Le Cong Cuong, Nguyen Minh Hieu", "Interview UI & Benchmark"),
        ("Week 13", "09/11/2026 - 15/11/2026", "Completed", "Production Docker Multi-Language Runtimes, Competency Radar Chart, Master Analytics", "Le Phuc Tien, Le My Loc, Nguyen Nhat Sinh, Hieu", "Multi-lang Sandbox"),
        ("Week 14", "16/11/2026 - 22/11/2026", "Completed", "Mobile Android APK QR Code, iOS Permission Config, 749 Tests Report v2.0", "Nguyen Minh Hieu, Whole Team", "Mobile App & 749 Tests"),
        ("Week 15", "23/11/2026 - 29/11/2026", "Completed", "Final System Regression Verification, 27 Slides Defense Deck, Project Hand-off", "Le My Loc, Nguyen Minh Hieu, Whole Team", "Defense Ready")
    ]

    for idx, row in enumerate(summary_rows, 1):
        fill = FILL_ZEBRA if idx % 2 == 1 else None
        ws.cell(row=r, column=1, value=row[0])
        ws.cell(row=r, column=2, value=row[1])
        status_cell = ws.cell(row=r, column=3, value=row[2])
        ws.cell(row=r, column=4, value=row[3])
        ws.cell(row=r, column=5, value=row[4])
        ws.cell(row=r, column=6, value=row[5])

        apply_row_style(ws, r, font=FONT_DATA, fill=fill, border=BORDER_THIN, col_start=1, col_end=6)
        ws.cell(row=r, column=1).alignment = ALIGN_CENTER
        ws.cell(row=r, column=2).alignment = ALIGN_CENTER
        status_cell.alignment = ALIGN_CENTER
        status_cell.fill = FILL_COMPLETED
        status_cell.font = FONT_COMPLETED
        ws.cell(row=r, column=4).alignment = ALIGN_LEFT
        ws.cell(row=r, column=5).alignment = ALIGN_LEFT
        ws.cell(row=r, column=6).alignment = ALIGN_CENTER
        ws.row_dimensions[r].height = 28
        r += 1

def generate_excel():
    wb = openpyxl.Workbook()

    # 1. Sheet: Executive Summary Dashboard
    ws_summary = wb.active
    ws_summary.title = "Summary Dashboard"
    build_summary_dashboard(ws_summary)

    # 2. Sheet: Consolidated All Weeks
    ws_all = wb.create_sheet(title="All Weeks")
    ws_all.views.sheetView[0].showGridLines = True
    set_sheet_column_widths(ws_all)

    current_row = 1
    for idx, week in enumerate(weeks_data, 1):
        current_row = write_week_report(ws_all, current_row, week, week_num=idx)
        current_row += 2 # 2 blank rows between weeks

    # 3. Individual Sheets: Week 1 to Week 15
    for idx, week in enumerate(weeks_data, 1):
        sheet_title = f"Week {idx}"
        ws_week = wb.create_sheet(title=sheet_title)
        ws_week.views.sheetView[0].showGridLines = True
        set_sheet_column_widths(ws_week)
        write_week_report(ws_week, 1, week, week_num=idx)

    # Save to target paths
    out_paths = [
        Path("docs/PROJECT_WEEKLY_REPORT.xlsx"),
        Path("PROJECT_WEEKLY_REPORT.xlsx")
    ]

    for p in out_paths:
        p.parent.mkdir(parents=True, exist_ok=True)
        wb.save(p)
        print(f"Successfully created Excel file: {p} ({p.stat().st_size:,} bytes)")

if __name__ == "__main__":
    generate_excel()
