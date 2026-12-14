import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CircleAlert, Flag, LogIn, X } from "lucide-react";
import { api, body } from "./api";
import type { Listing, ListingDraft, Offer, Post, Report, Seller } from "./types";
import { Modal } from "./components/ui";

interface ConfirmOptions {
  title: string;
  description: string;
  label: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}
interface ReportTarget {
  id: string;
  type: "listing" | "post";
  title: string;
}
interface AreaOption { id: string; name: string }
interface CatalogOption { id: string; type: string; name: string }
interface AccountRecord extends Seller { email: string; areaId: string; role: string; bio?: string }
interface AppState {
  listings: Listing[];
  setListings: React.Dispatch<React.SetStateAction<Listing[]>>;
  offers: Offer[];
  setOffers: React.Dispatch<React.SetStateAction<Offer[]>>;
  posts: Post[];
  setPosts: React.Dispatch<React.SetStateAction<Post[]>>;
  reports: Report[];
  setReports: React.Dispatch<React.SetStateAction<Report[]>>;
  saved: string[];
  toggleSaved: (id: string) => Promise<void>;
  user: Seller;
  setUser: React.Dispatch<React.SetStateAction<Seller>>;
  loggedIn: boolean;
  logout: () => Promise<void>;
  areas: AreaOption[];
  products: CatalogOption[];
  region: string;
  setRegion: (value: string) => void;
  draft: ListingDraft | null;
  setDraft: (value: ListingDraft | null) => void;
  marketState: "normal" | "error" | "loading";
  setMarketState: (value: "normal" | "error" | "loading") => void;
  notify: (message: string, error?: boolean) => void;
  confirm: (options: ConfirmOptions) => void;
  showInfo: (title: string, body: string) => void;
  requireAuth: () => boolean;
  openAuth: () => void;
  openReport: (target: ReportTarget) => void;
  refreshPrivateData: () => Promise<void>;
  loadMoreListings: () => Promise<boolean>;
  hasMoreListings: boolean;
  loadingMoreListings: boolean;
  updateProfile: (values: { name: string; areaId: string; bio: string; priceNotifications?: boolean }) => Promise<void>;
}

const AppContext = createContext<AppState | null>(null);
export const navigate = (path: string) => { window.location.hash = path; };
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("Missing AppProvider");
  return app;
}

export function useRoute() {
  const [hash, setHash] = useState(window.location.hash.slice(1) || "/");
  useEffect(() => {
    const change = () => { setHash(window.location.hash.slice(1) || "/"); window.scrollTo({ top: 0, behavior: "instant" }); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [path, query = ""] = hash.split("?");
  return { path, params: new URLSearchParams(query), hash };
}

const emptyUser: Seller = { id: "", name: "", initials: "PC", color: "mint", area: "" };
const initials = (name: string) => name.trim().split(/\s+/).slice(-2).map((part) => part[0]).join("").toLocaleUpperCase("vi") || "PC";

export function AppProvider({ children }: { children: ReactNode }) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [hasMoreListings, setHasMoreListings] = useState(false);
  const [loadingMoreListings, setLoadingMoreListings] = useState(false);
  const publicListingOffset = useRef(0);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [loggedIn, setLoggedIn] = useState(false);
  const [user, setUser] = useState<Seller>(emptyUser);
  const [areas, setAreas] = useState<AreaOption[]>([]);
  const areasRef = useRef<AreaOption[]>([]);
  const [products, setProducts] = useState<CatalogOption[]>([]);
  const [region, setRegion] = useState("Toàn quốc");
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const [marketState, setMarketState] = useState<"normal" | "error" | "loading">("loading");
  const [toast, setToast] = useState<{ message: string; error: boolean; id: number } | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmOptions | null>(null);
  const [info, setInfo] = useState<{ title: string; body: string } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportReason, setReportReason] = useState("Thông tin chưa chính xác");
  const [reportDetail, setReportDetail] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const notify = useCallback((message: string, error = false) => setToast({ message, error, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const toSeller = useCallback((record: AccountRecord): Seller => ({
    id: record.id,
    name: record.name,
    role: record.role,
    initials: initials(record.name),
    color: "mint",
    area: areasRef.current.find((area) => area.id === record.areaId)?.name || "",
    bio: record.bio || "",
    notifications: true,
  }), []);

  const refreshPrivateData = useCallback(async () => {
    const account = await api<AccountRecord>("auth/me");
    setUser(toSeller(account));
    setLoggedIn(true);
    const [mine, userOffers, savedIds, minePosts] = await Promise.all([
      api<Listing[]>("marketplace/mine/listings"),
      api<Offer[]>("marketplace/offers"),
      api<string[]>("marketplace/saved"),
      api<Post[]>("community/mine/posts"),
    ]);
    const relatedIds = [...new Set([...userOffers.map((offer) => offer.listingId), ...savedIds])];
    const relatedListings = await Promise.all(relatedIds.map(async (listingId) => {
      try { return await api<Listing>(`marketplace/listings/${encodeURIComponent(listingId)}`); }
      catch { return null; }
    }));
    const privateListings = [...mine, ...relatedListings.filter((item): item is Listing => item !== null)];
    setListings((current) => {
      const merged = new Map(current.map((item) => [item.id, item]));
      privateListings.forEach((item) => merged.set(item.id, item));
      return [...merged.values()];
    });
    setOffers(userOffers);
    setSaved(savedIds);
    setPosts((current) => [...minePosts, ...current.filter((item) => !minePosts.some((post) => post.id === item.id))]);
    if (account.role === "moderator") setReports(await api<Report[]>("moderation/reports?status=all"));
    else setReports([]);
  }, [toSeller]);

  const loadMoreListings = useCallback(async () => {
    if (loadingMoreListings || !hasMoreListings) return false;
    setLoadingMoreListings(true);
    try {
      const rows = await api<Listing[]>(`marketplace/listings?limit=50&offset=${publicListingOffset.current}`);
      publicListingOffset.current += rows.length;
      setHasMoreListings(rows.length === 50);
      setListings((current) => {
        const merged = new Map(current.map((item) => [item.id, item]));
        rows.forEach((item) => merged.set(item.id, item));
        return [...merged.values()];
      });
      return rows.length > 0;
    } finally {
      setLoadingMoreListings(false);
    }
  }, [hasMoreListings, loadingMoreListings]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const areaRows = await api<AreaOption[]>("areas");
        if (!active) return;
        areasRef.current = areaRows;
        setAreas(areaRows);
        const areaId = areaRows[0]?.id || "hcm";
        const [listingRows, postRows, productRows] = await Promise.all([
          api<Listing[]>("marketplace/listings?limit=50"),
          api<Post[]>("community/posts?limit=50"),
          api<Array<{ id: string; type: string; name: string }>>(`products?areaId=${encodeURIComponent(areaId)}`),
        ]);
        if (!active) return;
        setListings(listingRows);
        publicListingOffset.current = listingRows.length;
        setHasMoreListings(listingRows.length === 50);
        setPosts(postRows);
        setProducts(productRows);
        setMarketState("normal");
        try { await refreshPrivateData(); } catch { if (active) { setLoggedIn(false); setUser(emptyUser); } }
      } catch {
        if (active) { setMarketState("error"); notify("Chưa kết nối được máy chủ PCBuild. Vui lòng thử tải lại trang.", true); }
      }
    }
    void load();
    return () => { active = false; };
  }, [notify, refreshPrivateData]);

  const requireAuth = () => { if (loggedIn) return true; setAuthOpen(true); setAuthMode("login"); return false; };
  const toggleSaved = async (listingId: string) => {
    if (!requireAuth()) return;
    const next = !saved.includes(listingId);
    try {
      await api(`marketplace/listings/${encodeURIComponent(listingId)}/saved`, { method: "PUT", body: body({ saved: next }) });
      setSaved((previous) => next ? [...new Set([...previous, listingId])] : previous.filter((value) => value !== listingId));
      notify(next ? "Đã lưu tin vào tài khoản." : "Đã bỏ lưu tin đăng.");
    } catch (error) { notify(error instanceof Error ? error.message : "Không thể cập nhật tin đã lưu.", true); }
  };

  const logout = async () => {
    try { await api("auth/logout", { method: "POST", body: body({}) }); } catch { /* Hết phiên cũng cần xóa trạng thái cục bộ. */ }
    setLoggedIn(false); setUser(emptyUser); setOffers([]); setSaved([]); setReports([]);
    notify("Đã đăng xuất.");
  };

  const updateProfile = async (values: { name: string; areaId: string; bio: string; priceNotifications?: boolean }) => {
    const record = await api<AccountRecord>("auth/me", { method: "PUT", body: body({ ...values, preferences: { priceNotifications: values.priceNotifications ?? true } }) });
    setUser(toSeller(record));
  };

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const route = authMode === "login" ? "auth/login" : "auth/register";
      const payload = authMode === "login"
        ? { email: authEmail.trim(), password: authPassword }
        : { name: authName.trim(), email: authEmail.trim(), password: authPassword, areaId: areas[0]?.id || "hcm" };
      const result = await api<{ user: AccountRecord }>(route, { method: "POST", body: body(payload) });
      setUser(toSeller(result.user));
      setLoggedIn(true);
      setAuthOpen(false);
      setAuthPassword("");
      await refreshPrivateData();
      notify(authMode === "login" ? "Đăng nhập thành công." : "Tạo tài khoản thành công.");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Không thể đăng nhập lúc này.");
    } finally { setAuthBusy(false); }
  }

  const closeAuth = () => { setAuthOpen(false); setAuthError(""); };
  const closeReport = () => setReportTarget(null);
  return (
    <AppContext.Provider value={{
      listings, setListings, offers, setOffers, posts, setPosts, reports, setReports, saved, toggleSaved,
      user, setUser, loggedIn, logout, areas, products, region, setRegion, draft, setDraft, marketState, setMarketState,
      notify, confirm: setConfirmation, showInfo: (title, message) => setInfo({ title, body: message }),
      requireAuth, openAuth: () => { setAuthMode("login"); setAuthOpen(true); },
      openReport: (target) => { if (requireAuth()) { setReportTarget(target); setReportReason("Thông tin chưa chính xác"); setReportDetail(""); } },
      refreshPrivateData, loadMoreListings, hasMoreListings, loadingMoreListings, updateProfile,
    }}>
      {children}
      {toast && <div className={`toast ${toast.error ? "toast-error" : ""}`} role="status">
        {toast.error ? <CircleAlert size={19} /> : <Check size={19} />}<span>{toast.message}</span>
        <button aria-label="Đóng thông báo" onClick={() => setToast(null)}><X size={16} /></button>
      </div>}
      {confirmation && <Modal title={confirmation.title} onClose={() => setConfirmation(null)}>
        <p className="modal-copy">{confirmation.description}</p><div className="modal-actions">
          <button className="btn btn-secondary" onClick={() => setConfirmation(null)}>Hủy</button>
          <button className={`btn ${confirmation.danger ? "btn-danger" : "btn-primary"}`} onClick={() => { void confirmation.onConfirm(); setConfirmation(null); }}>{confirmation.label}</button>
        </div>
      </Modal>}
      {info && <Modal title={info.title} onClose={() => setInfo(null)}><p className="modal-copy preserve-lines">{info.body}</p>
        <div className="modal-actions"><button className="btn btn-primary" onClick={() => setInfo(null)}>Đã hiểu</button></div>
      </Modal>}
      {authOpen && <Modal title="Kết nối cùng cộng đồng PCBuild" onClose={closeAuth}>
        <div className="auth-illustration"><LogIn size={32} /></div>
        <h3 className="modal-subtitle">{authMode === "login" ? "Chào mừng bạn trở lại." : "Tạo tài khoản PCBuild."}</h3>
        <p className="modal-copy text-center">Đăng nhập để lưu tin, trao đổi và chia sẻ cùng cộng đồng.</p>
        <form onSubmit={submitAuth} className="auth-form">
          {authMode === "register" && <div className="field"><label htmlFor="auth-name">Tên hiển thị</label><input id="auth-name" autoComplete="name" minLength={2} maxLength={100} required value={authName} onChange={(event) => setAuthName(event.target.value)} /></div>}
          <div className="field"><label htmlFor="auth-email">Email</label><input id="auth-email" type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} /></div>
          <div className="field"><label htmlFor="auth-password">Mật khẩu</label><input id="auth-password" type="password" minLength={8} autoComplete={authMode === "login" ? "current-password" : "new-password"} required value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} /></div>
          {authError && <p className="field-message" role="alert">{authError}</p>}
          <button className="btn btn-primary w-full" type="submit" disabled={authBusy}>{authBusy ? "Đang xử lý…" : authMode === "login" ? "Đăng nhập" : "Tạo tài khoản"}</button>
        </form>
        <button className="btn btn-ghost w-full mt-2" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthError(""); }}>
          {authMode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}
        </button>
      </Modal>}
      {reportTarget && <Modal title="Báo cáo nội dung" onClose={closeReport}>
        <div className="report-subject"><Flag size={19} /><span>{reportTarget.title}</span></div>
        <form onSubmit={async (event) => {
          event.preventDefault();
          try {
            await api("content-reports", { method: "POST", body: body({ targetId: reportTarget.id, targetType: reportTarget.type, title: reportTarget.title, reason: reportReason, detail: reportDetail }) });
            closeReport(); notify("Đã gửi báo cáo để đội ngũ xem xét.");
          } catch (error) { notify(error instanceof Error ? error.message : "Không gửi được báo cáo.", true); }
        }}>
          <div className="field"><label htmlFor="report-reason">Lý do báo cáo</label><select id="report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            {["Thông tin chưa chính xác", "Nội dung không phù hợp", "Nghi ngờ lừa đảo", "Tin trùng lặp / spam", "Lý do khác"].map((reason) => <option key={reason}>{reason}</option>)}
          </select></div>
          <div className="field"><label htmlFor="report-detail">Thông tin bổ sung <span className="muted">(không bắt buộc)</span></label><textarea id="report-detail" rows={4} value={reportDetail} onChange={(event) => setReportDetail(event.target.value)} maxLength={1500} placeholder="Mô tả vấn đề để đội ngũ hiểu rõ hơn…" /></div>
          <p className="field-hint">Báo cáo được xem xét, không tự động ẩn nội dung.</p>
          <div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={closeReport}>Hủy</button><button className="btn btn-primary" type="submit">Gửi báo cáo</button></div>
        </form>
      </Modal>}
    </AppContext.Provider>
  );
}
