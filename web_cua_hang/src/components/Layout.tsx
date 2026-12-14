import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Shield,
  UserRound,
  X,
} from "lucide-react";
import { navigate, useApp } from "../context";
import { Avatar } from "./ui";

export function Logo() {
  return (
    <a className="brand" href="#/" aria-label="PCBuild — Trang chủ">
      <svg viewBox="0 0 36 40" width="33" height="37" fill="none" aria-hidden="true">
        <path d="M18 2 33 10.5V29L18 38 3 29V10.5L18 2Z" stroke="currentColor" strokeWidth="2.2" />
        <path
          d="m3 10.5 15 9 15-9M18 19.5V38M10.5 6.5l15 9V25l-7.5 4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
      <span>
        PCBuild<span className="brand-dot">.</span>
        <small>LẮP PC · KẾT NỐI · CHIA SẺ</small>
      </span>
    </a>
  );
}

export function Layout({ path, children }: { path: string; children: ReactNode }) {
  const app = useApp();
  const [query, setQuery] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountMenu, setAccountMenu] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMobileMenu(false);
    setAccountMenu(false);
  }, [path]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes((event.target as HTMLElement).tagName)
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setAccountMenu(false);
        setMobileMenu(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountMenu(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);
  const search = (event: React.FormEvent) => {
    event.preventDefault();
    navigate(`/cho-pc${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
    searchRef.current?.blur();
    setMobileMenu(false);
  };
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <Logo />
          <nav className="desktop-nav" aria-label="Điều hướng chính">
            <a
              href="#/cho-pc"
              className={
                path === "/" || path.startsWith("/cho-pc") || path.startsWith("/tin/")
                  ? "active"
                  : ""
              }
            >
              Chợ PC
            </a>
            <a
              href="#/cong-dong"
              className={path.includes("cong-dong") || path.includes("bai-viet") ? "active" : ""}
            >
              Cộng đồng
            </a>
            <a href="#/tai-khoan?tab=builds" className={path.includes("/build/") || path.includes("tai-khoan") ? "active" : ""}>
              Cấu hình PC
            </a>
          </nav>
          <form className="header-search" onSubmit={search} role="search">
            <Search size={17} />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm linh kiện, bài viết..."
              aria-label="Tìm kiếm toàn site"
            />
            <kbd>/</kbd>
          </form>
          <label className="header-location">
            <MapPin size={16} />
            <select
              aria-label="Chọn khu vực"
              value={app.region}
              onChange={(event) => app.setRegion(event.target.value)}
            >
              <option>Toàn quốc</option>
              {app.areas.map((area) => (
                <option key={area.id} value={area.name}>{area.name}</option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
          <button
            className="btn btn-primary header-post"
            onClick={() => {
              if (app.requireAuth()) navigate("/dang-tin");
            }}
          >
            <Plus size={17} />
            Đăng tin
          </button>
          <a className="icon-button header-inbox" href="#/hop-thu" aria-label="Hộp thư marketplace">
            <MessageSquare size={20} />
            {app.loggedIn &&
              app.user.notifications !== false &&
              app.offers.some((offer) => offer.status === "new") && (
                <span className="notification-dot" />
              )}
          </a>
          <div className="account-menu-wrap" ref={accountRef}>
            {app.loggedIn ? (
              <button
                className={`avatar-button ${accountMenu ? "selected" : ""}`}
                aria-label="Mở menu tài khoản"
                aria-expanded={accountMenu}
                onClick={() => setAccountMenu(!accountMenu)}
              >
                <Avatar person={app.user} />
              </button>
            ) : (
              <button className="btn btn-secondary login-button" onClick={app.openAuth}>
                <UserRound size={16} />
                <span>Đăng nhập</span>
              </button>
            )}
            {accountMenu && (
              <div className="account-dropdown">
                <div className="account-dropdown-head">
                  <Avatar person={app.user} />
                  <div>
                    <strong>{app.user.name}</strong>
                    <small>Tài khoản PCBuild</small>
                  </div>
                </div>
                <a href="#/tai-khoan">
                  <UserRound size={16} />
                  Trang cá nhân
                </a>
                <a href="#/tai-khoan?tab=saved">
                  <Bookmark size={16} />
                  Tin đã lưu<span>{app.saved.length}</span>
                </a>
                <a href="#/tai-khoan?tab=settings">
                  <Settings size={16} />
                  Cài đặt tài khoản
                </a>
                {app.user.role === "moderator" && <a href="#/dieu-phoi">
                  <Shield size={16} />
                  Điều phối
                </a>}
                <button
                  onClick={() => {
                    setAccountMenu(false);
                    void app.logout();
                  }}
                >
                  <LogOut size={16} />
                  Đăng xuất
                </button>
              </div>
            )}
          </div>
          <button
            className="icon-button mobile-menu-button"
            onClick={() => setMobileMenu(!mobileMenu)}
            aria-label={mobileMenu ? "Đóng menu" : "Mở menu điều hướng"}
            aria-expanded={mobileMenu}
          >
            {mobileMenu ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {mobileMenu && (
          <div className="mobile-menu">
            <form className="mobile-search" onSubmit={search}>
              <Search size={18} />
              <input
                aria-label="Tìm kiếm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm linh kiện, bài viết..."
              />
              <button className="icon-button" aria-label="Tìm kiếm">
                <ArrowRight size={18} />
              </button>
            </form>
            <nav>
              <a href="#/cho-pc">Chợ PC</a>
              <a href="#/cong-dong">Cộng đồng</a>
              <a href="#/tai-khoan?tab=builds">Cấu hình PC</a>
              <a href="#/hop-thu">Hộp thư</a>
              <a href="#/tai-khoan">Tài khoản</a>
            </nav>
            <label className="mobile-region">
              <MapPin size={16} />
              <select
                aria-label="Khu vực trên mobile"
                value={app.region}
                onChange={(e) => app.setRegion(e.target.value)}
              >
                <option>Toàn quốc</option>
                {app.areas.map((area) => (
                  <option key={area.id} value={area.name}>{area.name}</option>
                ))}
              </select>
            </label>
            <button
              className="btn btn-primary w-full"
              onClick={() => {
                if (app.requireAuth()) navigate("/dang-tin");
              }}
            >
              Đăng tin mới
              <Plus size={16} />
            </button>
          </div>
        )}
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="container footer-top">
          <div className="footer-brand">
            <Logo />
            <p>
              Linh kiện tìm chủ mới.
              <br />
              Đam mê kết nối đam mê.
            </p>
            <span className="footer-community">
              <span className="live-dot" />
              Được tạo nên từ cộng đồng PC
            </span>
          </div>
          <div>
            <h4>Khám phá</h4>
            <a href="#/cho-pc">Chợ linh kiện</a>
            <a href="#/tai-khoan?tab=builds">Build đã lưu</a>
            <a href="#/dang-tin">Đăng tin của bạn</a>
          </div>
          <div>
            <h4>Cộng đồng</h4>
            <a href="#/cong-dong">Bài viết & thảo luận</a>
            <a href="#/cong-dong?topic=Kinh%20nghi%E1%BB%87m">Chia sẻ kinh nghiệm</a>
            <button
              onClick={() =>
                app.showInfo(
                  "Nguyên tắc cộng đồng",
                  "Tôn trọng các thành viên, trao đổi đúng chủ đề và không đăng nội dung gây hiểu lầm.\n\nChỉ chia sẻ thông tin bạn có quyền sử dụng. Không công khai dữ liệu cá nhân của người khác.\n\nBạn có thể báo cáo nội dung để điều phối viên xem xét.",
                )
              }
            >
              Nguyên tắc cộng đồng
            </button>
          </div>
          <div>
            <h4>PCBuild</h4>
            <button
              onClick={() =>
                app.showInfo(
                  "Mua bán chủ động, trao đổi rõ ràng",
                  "PCBuild kết nối người mua và người bán, không phải bên bán linh kiện.\n\nNên trao đổi kỹ, xin ảnh thực tế và hẹn kiểm tra trực tiếp. Không chuyển tiền khi chưa xác minh được người nhận và tình trạng linh kiện.\n\nGiá chào là giá người bán tự đặt, không phải giá thị trường tham khảo. PCBuild hiện không xử lý thanh toán, vận chuyển hoặc bảo hành.",
                )
              }
            >
              An toàn khi mua bán
            </button>
            <button
              onClick={() =>
                app.showInfo(
                  "Về PCBuild",
                  "PCBuild giúp người dùng quản lý cấu hình, tham khảo catalog linh kiện và kết nối mua bán trong cộng đồng. Tin đăng, đề nghị và bài viết được lưu qua API và SQL Server.\n\nPCBuild không xử lý thanh toán hoặc vận chuyển; người mua và người bán tự kiểm tra sản phẩm, thỏa thuận và giao dịch.",
                )
              }
            >
              Về PCBuild
            </button>
            {app.loggedIn && app.user.role === "moderator" && <a href="#/dieu-phoi">Điều phối nội dung</a>}
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© 2026 PCBuild. Cấu hình hôm nay, mở lối ngày mai.</span>
          <span className="prototype-note">Dịch vụ cộng đồng PCBuild</span>
        </div>
      </footer>
    </div>
  );
}
