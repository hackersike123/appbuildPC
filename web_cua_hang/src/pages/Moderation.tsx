import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleAlert,
  Eye,
  EyeOff,
  Flag,
  Info,
  LogIn,
  RotateCcw,
  Search,
  Shield,
} from "lucide-react";
import { useApp } from "../context";
import { api, body } from "../api";
import { Avatar, Breadcrumb, EmptyState, Modal, PageHeading } from "../components/ui";
import type { Report } from "../types";

export default function Moderation() {
  const app = useApp();
  const [tab, setTab] = useState("pending");
  const [selectedId, setSelectedId] = useState(
    app.reports.find((report) => report.status === "pending")?.id || app.reports[0]?.id || "",
  );
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [contentOpen, setContentOpen] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const selected = app.reports.find((report) => report.id === selectedId);
  const listing =
    selected?.targetType === "listing"
      ? app.listings.find((item) => item.id === selected.targetId)
      : undefined;
  const post =
    selected?.targetType === "post"
      ? app.posts.find((item) => item.id === selected.targetId)
      : undefined;
  const hidden = listing?.status === "hidden" || post?.hidden;
  const queue = app.reports.filter(
    (report) =>
      (tab === "all" || report.status === tab) &&
      `${report.id} ${report.title} ${report.reason}`
        .toLocaleLowerCase("vi")
        .includes(query.toLocaleLowerCase("vi")),
  );
  if (!app.loggedIn)
    return (
      <div className="container page-shell">
        <EmptyState
          icon={<LogIn size={28} />}
          title="Đăng nhập để mở khu vực điều phối"
          description="Khu vực này dành cho tài khoản được cấp quyền điều phối nội dung."
          action={
            <button className="btn btn-primary" onClick={app.openAuth}>
              Đăng nhập
            </button>
          }
        />
      </div>
    );
  if (app.user.role !== "moderator") return <div className="container page-shell"><EmptyState icon={<Shield size={28} />} title="Bạn chưa có quyền điều phối" description="Chỉ tài khoản điều phối viên mới được xem báo cáo và xử lý nội dung." action={<a className="btn btn-secondary" href="#/">Về trang chủ</a>} /></div>;
  function resolve(action: "hide" | "restore" | "dismiss") {
    if (!selected) return;
    if (reason.trim().length < 5) {
      setError("Vui lòng ghi lý do xử lý, tối thiểu 5 ký tự.");
      reasonRef.current?.focus();
      return;
    }
    const label =
      action === "hide"
        ? "Ẩn nội dung"
        : action === "restore"
          ? "Khôi phục nội dung"
          : "Kết thúc báo cáo";
    const report: Report = selected;
    app.confirm({
      title: `${label}?`,
      description:
        action === "hide"
          ? "Nội dung sẽ bị ẩn khỏi khu vực công khai, không bị xóa. Lý do xử lý sẽ được ghi lại."
          : action === "restore"
            ? "Nội dung sẽ trở về trạng thái trước khi ẩn. Lý do khôi phục sẽ được ghi vào lịch sử xử lý."
            : "Báo cáo sẽ được đánh dấu đã xử lý, không thay đổi trạng thái nội dung.",
      label: `Xác nhận ${action === "hide" ? "ẩn" : action === "restore" ? "khôi phục" : "kết thúc"}`,
      danger: action === "hide",
      onConfirm: async () => {
        try {
          const updated = await api<Report>(`moderation/reports/${encodeURIComponent(report.id)}`, { method: "PATCH", body: body({ action, reason: reason.trim() }) });
          if (action !== "dismiss" && report.targetType === "listing") app.setListings((previous) => previous.map((item) => item.id !== report.targetId ? item : action === "hide" ? { ...item, moderationPreviousStatus: item.status === "closed" ? "closed" : item.moderationPreviousStatus || "open", status: "hidden" } : { ...item, status: item.moderationPreviousStatus || "open", moderationPreviousStatus: undefined }));
          if (action !== "dismiss" && report.targetType === "post") app.setPosts((previous) => previous.map((item) => item.id === report.targetId ? { ...item, hidden: action === "hide" } : item));
          app.setReports((previous) => previous.map((item) => item.id === report.id ? updated : item));
          setReason(""); setError(""); app.notify(`Đã ${label.toLocaleLowerCase("vi")} và ghi lại lý do.`);
        } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không lưu được quyết định.", true); }
      },
    });
  }
  return (
    <div className="container page-shell moderation-page">
      <Breadcrumb
        items={[{ label: "Tài khoản", href: "#/tai-khoan" }, { label: "Điều phối nội dung" }]}
      />
      <PageHeading
        eyebrow="KHÔNG GIAN ĐIỀU PHỐI"
        title="Giữ cho kết nối luôn tích cực."
        description="Xem báo cáo, đối chiếu nội dung và ghi rõ lý do cho mỗi quyết định."
      >
        <span className="moderator-role">
          <Shield size={15} />
          Điều phối viên<span>ĐÃ XÁC THỰC</span>
        </span>
      </PageHeading>
      <div className="notice">
        <Info size={17} />
        <span>
          Quyết định điều phối được ghi vào nhật ký hệ thống và có thể được kiểm tra sau này.
        </span>
      </div>
      <div className="moderation-stats">
        <div>
          <span>
            <Flag size={16} />
            Chờ xem xét
          </span>
          <strong>
            {app.reports
              .filter((report) => report.status === "pending")
              .length.toString()
              .padStart(2, "0")}
          </strong>
        </div>
        <div>
          <span>
            <CheckCheck size={16} />
            Đã xử lý
          </span>
          <strong>
            {app.reports
              .filter((report) => report.status === "resolved")
              .length.toString()
              .padStart(2, "0")}
          </strong>
        </div>
        <div>
          <span>
            <EyeOff size={16} />
            Nội dung đang ẩn
          </span>
          <strong>
            {(
              app.listings.filter((item) => item.status === "hidden").length +
              app.posts.filter((item) => item.hidden).length
            )
              .toString()
              .padStart(2, "0")}
          </strong>
        </div>
      </div>
      <div className="moderation-layout">
        <aside className="report-queue panel">
          <div className="report-queue-heading">
            <h2>Hàng đợi báo cáo</h2>
            <span>{app.reports.length}</span>
          </div>
          <div className="report-queue-tabs">
            {[
              ["pending", "Chờ xem xét"],
              ["resolved", "Đã xử lý"],
              ["all", "Tất cả"],
            ].map(([key, label]) => (
              <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
          <div className="report-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Tìm báo cáo"
              placeholder="Tìm mã hoặc nội dung..."
            />
          </div>
          <div className="report-queue-list">
            {queue.map((report) => (
              <button
                className={`report-queue-item ${selectedId === report.id ? "selected" : ""}`}
                key={report.id}
                onClick={() => {
                  setSelectedId(report.id);
                  setReason("");
                  setError("");
                }}
              >
                <div>
                  <span>{report.id}</span>
                  <small>{report.time}</small>
                </div>
                <h3>{report.title}</h3>
                <p>
                  <Flag size={11} />
                  {report.reason}
                </p>
                <div>
                  <span
                    className={`status-badge ${report.status === "pending" ? "status-exchanging" : "status-open"}`}
                  >
                    {report.status === "pending" ? "Chờ xem xét" : "Đã xử lý"}
                  </span>
                  <span className="report-type">
                    {report.targetType === "listing" ? "Tin đăng" : "Bài viết"}
                  </span>
                </div>
              </button>
            ))}
            {!queue.length && (
              <div className="queue-empty">
                <CheckCheck size={29} />
                <h3>Hàng đợi đã gọn gàng.</h3>
                <p>Chưa có báo cáo phù hợp bộ lọc.</p>
                <button
                  onClick={() => {
                    setTab("all");
                    setQuery("");
                  }}
                >
                  Xem tất cả báo cáo
                </button>
              </div>
            )}
          </div>
        </aside>
        <section className="moderation-detail">
          {selected ? (
            <>
              <div className="panel report-detail-card">
                <div className="report-detail-top">
                  <div>
                    <span className="eyebrow">BÁO CÁO {selected.id}</span>
                    <h2>Đối chiếu trước khi quyết định</h2>
                  </div>
                  <span
                    className={`status-badge ${selected.status === "pending" ? "status-exchanging" : "status-open"}`}
                  >
                    {selected.status === "pending" ? "Chờ xem xét" : "Đã xử lý"}
                  </span>
                </div>
                <div className="report-reason-box">
                  <Flag size={18} />
                  <div>
                    <strong>{selected.reason}</strong>
                    <p>{selected.detail}</p>
                  </div>
                </div>
                <div className="reported-content">
                  <div className="reported-content-heading">
                    <span>NỘI DUNG ĐƯỢC BÁO CÁO</span>
                    <span className={`status-badge ${hidden ? "status-hidden" : "status-open"}`}>
                      {hidden ? "Đang ẩn" : "Đang hiển thị"}
                    </span>
                  </div>
                  <div className="reported-content-preview">
                    {(listing?.image || post?.image) && (
                      <img src={listing?.image || post?.image} alt="Nội dung được báo cáo" />
                    )}
                    <div>
                      <span className="topic-text">
                        {selected.targetType === "listing"
                          ? "Tin marketplace"
                          : `Bài viết · ${post?.topic || ""}`}
                      </span>
                      <h3>{selected.title}</h3>
                      <p>
                        {(
                          listing?.description ||
                          post?.body ||
                          "Nội dung không còn khả dụng."
                        ).slice(0, 190)}
                        ...
                      </p>
                      {(listing || post) && (
                        <span className="reported-author">
                          <Avatar person={(listing?.seller || post?.author)!} size="small" />
                          {listing?.seller.name || post?.author.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    className="btn btn-secondary btn-small"
                    disabled={!listing && !post}
                    onClick={() => setContentOpen(true)}
                  >
                    <Eye size={14} />
                    Xem toàn bộ nội dung
                  </button>
                </div>
              </div>
              <div className="panel moderation-actions">
                <h2 className="panel-title">Quyết định & lý do</h2>
                <p>Nêu rõ căn cứ xử lý. Không tự kết luận từ một báo cáo đơn lẻ.</p>
                <div className={`field ${error ? "field-error" : ""}`}>
                  <label htmlFor="moderation-reason">
                    Lý do xử lý <span className="required">*</span>
                  </label>
                  <textarea
                    ref={reasonRef}
                    id="moderation-reason"
                    rows={4}
                    value={reason}
                    maxLength={1500}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setError("");
                    }}
                    placeholder="Mô tả nội dung đã kiểm tra và lý do ẩn, khôi phục hoặc không xử lý..."
                  />
                  {error && (
                    <span className="field-message" role="alert">
                      {error}
                    </span>
                  )}
                </div>
                <div className="moderation-action-buttons">
                  {hidden ? (
                    <button className="btn btn-primary" onClick={() => resolve("restore")}>
                      <RotateCcw size={16} />
                      Khôi phục nội dung
                    </button>
                  ) : (
                    <button
                      className="btn btn-danger-outline"
                      disabled={!listing && !post}
                      onClick={() => resolve("hide")}
                    >
                      <EyeOff size={16} />
                      Ẩn nội dung
                    </button>
                  )}
                  <button className="btn btn-secondary" onClick={() => resolve("dismiss")}>
                    <Check size={16} />
                    Không cần ẩn / kết thúc báo cáo
                  </button>
                </div>
              </div>
              {!!selected.history?.length && (
                <div className="panel moderation-history">
                  <h2 className="panel-title">Lịch sử xử lý trong phiên</h2>
                  {selected.history.map((entry, index) => (
                    <div key={index}>
                      <Check size={15} />
                      <div>
                        <strong>
                          {entry.action}
                          <span>{entry.time}</span>
                        </strong>
                        <p>{entry.reason}</p>
                          <small>Điều phối viên · {app.user.name}</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="panel">
              <EmptyState
                icon={<Shield size={30} />}
                title="Chọn báo cáo để xem xét"
                description="Nội dung, thông tin báo cáo và các thao tác xử lý sẽ hiển thị tại đây."
              />
            </div>
          )}
        </section>
      </div>
      {contentOpen && selected && (
        <Modal title="Nội dung gốc được báo cáo" onClose={() => setContentOpen(false)} wide>
          <span className="topic-text">
            {selected.targetType === "listing" ? "Tin đăng" : "Bài viết"}
          </span>
          <h3 className="reported-modal-title">{selected.title}</h3>
          {(listing?.image || post?.image) && (
            <img
              className="reported-modal-image"
              src={listing?.image || post?.image}
              alt={selected.title}
            />
          )}
          <p className="description-text">{listing?.description || post?.body}</p>
          <div className="notice mt-5">
            <Info size={16} />
            <span>
              Nội dung do người đăng khai báo. Việc xem xét không xác nhận chất lượng hoặc tình
              trạng linh kiện.
            </span>
          </div>
        </Modal>
      )}
    </div>
  );
}
