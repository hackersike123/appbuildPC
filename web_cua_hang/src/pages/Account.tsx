import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Box,
  Check,
  ChevronRight,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  LogIn,
  MapPin,
  MessageSquare,
  PenLine,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  Tag,
  Trash2,
} from "lucide-react";
import { money, offerLabels } from "../data";
import { api, body } from "../api";
import { navigate, useApp } from "../context";
import { ListingCard } from "../components/ListingCard";
import { Avatar, Breadcrumb, EmptyState, Field, PageHeading } from "../components/ui";
import type { Listing } from "../types";

const menu = [
  { id: "listings", label: "Tin đăng của tôi", icon: LayoutDashboard },
  { id: "saved", label: "Tin đã lưu", icon: Bookmark },
  { id: "offers", label: "Đề nghị mua bán", icon: Tag },
  { id: "messages", label: "Hộp thư", icon: MessageSquare },
  { id: "posts", label: "Bài viết của tôi", icon: FileText },
  { id: "builds", label: "Cấu hình PC", icon: Box },
  { id: "settings", label: "Cài đặt tài khoản", icon: Settings },
];

type BuildComponent = { id: string; name: string; price: number } | null;
type BuildSummary = { id: string; name: string; budget: number; areaId: string; version: number; components: Record<string, BuildComponent>; totalPrice: number };
const buildTypes = ["CPU", "MAINBOARD", "GPU", "RAM", "SSD", "PSU", "CASE", "TẢN NHIỆT"];
const buildTypeNames: Record<string, string> = { CPU: "CPU", MAINBOARD: "Mainboard", GPU: "Card đồ họa", RAM: "RAM", SSD: "Ổ lưu trữ", PSU: "Nguồn", CASE: "Vỏ máy", "TẢN NHIỆT": "Tản nhiệt" };

export default function Account({ params }: { params: URLSearchParams }) {
  const app = useApp();
  const tab = params.get("tab") || "listings";
  const [listingTab, setListingTab] = useState("open");
  const [name, setName] = useState(app.user.name);
  const [area, setArea] = useState(app.areas.find((item) => item.name === app.user.area)?.id || app.areas[0]?.id || "");
  const [bio, setBio] = useState(app.user.bio || "");
  const [notifications, setNotifications] = useState(app.user.notifications ?? true);
  const [error, setError] = useState("");
  const [builds, setBuilds] = useState<BuildSummary[]>([]);
  const [shareTokens, setShareTokens] = useState<Record<string, string>>({});
  const [buildName, setBuildName] = useState("");
  const [buildBudget, setBuildBudget] = useState("20000000");
  const [buildArea, setBuildArea] = useState("");
  const mine = app.listings.filter((listing) => listing.seller.id === app.user.id);
  const myPosts = app.posts.filter((post) => post.author.id === app.user.id);
  const saved = app.listings.filter((listing) => app.saved.includes(listing.id));
  useEffect(() => {
    if (!app.loggedIn) return;
    setName(app.user.name);
    setArea(app.areas.find((item) => item.name === app.user.area)?.id || app.areas[0]?.id || "");
    setBio(app.user.bio || "");
  }, [app.loggedIn, app.user.id, app.user.name, app.user.area, app.user.bio, app.areas]);
  useEffect(() => {
    if (!app.loggedIn || tab !== "builds") return;
    let active = true;
    void api<BuildSummary[]>("builds").then((rows) => { if (active) setBuilds(rows); }).catch((failure) => app.notify(failure instanceof Error ? failure.message : "Không tải được cấu hình.", true));
    return () => { active = false; };
  }, [app.loggedIn, app.notify, tab]);
  if (!app.loggedIn)
    return (
      <div className="container page-shell">
        <Breadcrumb items={[{ label: "Tài khoản" }]} />
        <EmptyState
          icon={<LogIn size={28} />}
          title="Góc của bạn đang chờ"
          description="Đăng nhập để xem tin đăng, đề nghị và các tin bạn đã lưu."
          action={
            <button className="btn btn-primary" onClick={app.openAuth}>
              Đăng nhập
              <ArrowRight size={16} />
            </button>
          }
        />
      </div>
    );
  function changeListing(listing: Listing) {
    const closing = listing.status === "open";
    app.confirm({
      title: closing ? "Đóng tin đăng này?" : "Mở lại tin đăng?",
      description: closing
        ? "Tin sẽ không còn nhận đề nghị mới và được chuyển sang danh sách đã đóng. Các hội thoại hiện có vẫn giữ nguyên."
        : "Tin sẽ được hiển thị lại trong Chợ PC với nội dung và giá chào hiện tại.",
      label: closing ? "Xác nhận đóng tin" : "Xác nhận mở lại",
      onConfirm: async () => {
        try {
      const updated = await api<Listing>(`marketplace/listings/${encodeURIComponent(listing.id)}`, { method: "PATCH", body: body({ status: closing ? "closed" : "open" }) });
          app.setListings((previous) => previous.map((item) => item.id === listing.id ? updated : item));
          app.notify(closing ? "Đã đóng tin đăng." : "Đã mở lại tin đăng.");
        } catch (error) {
          app.notify(error instanceof Error ? error.message : "Không cập nhật được tin đăng.", true);
        }
      },
    });
  }
  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError("Tên hiển thị cần ít nhất 2 ký tự.");
      return;
    }
    try {
      await app.updateProfile({ name: name.trim(), areaId: area, bio, priceNotifications: notifications });
      app.setListings((previous) => previous.map((listing) => listing.seller.id === app.user.id ? { ...listing, seller: { ...listing.seller, name: name.trim(), area: app.areas.find((item) => item.id === area)?.name || "" } } : listing));
      app.setPosts((previous) => previous.map((post) => post.author.id === app.user.id ? { ...post, author: { ...post.author, name: name.trim() } } : post));
      setError("");
      app.notify("Đã lưu cài đặt tài khoản.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không lưu được cài đặt.");
    }
  }
  async function createBuild(event: React.FormEvent) {
    event.preventDefault();
    try {
      const created = await api<BuildSummary>("builds", { method: "POST", body: body({ name: buildName.trim() || "Build mới", budget: Number(buildBudget), areaId: buildArea || app.areas[0]?.id }) });
      setBuilds((previous) => [created, ...previous]); setBuildName(""); app.notify("Đã tạo cấu hình PC.");
    } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không tạo được cấu hình.", true); }
  }
  async function updateBuildComponent(build: BuildSummary, componentType: string, productId: string) {
    try {
      const updated = await api<BuildSummary>(`builds/${encodeURIComponent(build.id)}/components/${encodeURIComponent(componentType)}`, { method: "PUT", body: body({ productId: productId || null, expectedVersion: build.version }) });
      setBuilds((previous) => previous.map((item) => item.id === updated.id ? updated : item));
      app.notify(`Đã cập nhật ${buildTypeNames[componentType]}.`);
    } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không cập nhật được linh kiện.", true); }
  }
  async function shareBuild(build: BuildSummary) {
    try {
      const result = await api<{ token: string }>(`builds/${encodeURIComponent(build.id)}/share`, { method: "POST", body: body({ confirmed: true }) });
      setShareTokens((previous) => ({ ...previous, [build.id]: result.token }));
      const link = `${window.location.origin}/#/build/share/${result.token}`;
      await navigator.clipboard?.writeText(link).catch(() => {});
      app.notify("Đã tạo liên kết snapshot; liên kết đã được sao chép nếu trình duyệt cho phép.");
    } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không tạo được liên kết chia sẻ.", true); }
  }
  async function revokeBuildShare(build: BuildSummary) {
    try {
      await api(`builds/${encodeURIComponent(build.id)}/shares`, { method: "DELETE" });
      setShareTokens((previous) => { const next = { ...previous }; delete next[build.id]; return next; });
      app.notify("Đã thu hồi các liên kết snapshot của cấu hình.");
    } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không thu hồi được liên kết.", true); }
  }
  return (
    <div className="container page-shell account-page">
      <Breadcrumb items={[{ label: "Tài khoản của tôi" }]} />
      <PageHeading
        title={`Chào ${app.user.name.split(" ")[0]}, đây là góc của bạn.`}
        description="Quản lý tin đăng, kết nối và những chia sẻ của bạn ở một nơi."
      >
        <a className="btn btn-primary" href="#/dang-tin">
          <Plus size={16} />
          Đăng tin mới
        </a>
      </PageHeading>
      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="account-profile panel">
            <Avatar person={app.user} size="large" />
            <h2>{app.user.name}</h2>
            <span>
              <MapPin size={12} />
              {app.user.area}
            </span>
            <small>Tài khoản PCBuild</small>
          </div>
          <nav className="account-nav panel" aria-label="Quản lý tài khoản">
            {menu.map((item) => (
              <a
                key={item.id}
                href={item.id === "messages" ? "#/hop-thu" : `#/tai-khoan?tab=${item.id}`}
                className={tab === item.id ? "active" : ""}
              >
                <item.icon size={17} />
                {item.label}
                {item.id === "saved" && <span>{app.saved.length}</span>}
                <ChevronRight size={12} />
              </a>
            ))}
          </nav>
          {app.user.role === "moderator" && <button className="account-moderator-link" onClick={() => navigate("/dieu-phoi")}>
            <Shield size={19} /><span>Điều phối nội dung<small>Khu vực dành cho điều phối viên</small></span><ArrowUpRight size={15} />
          </button>}
        </aside>
        <section className="account-content">
          {tab === "listings" && (
            <>
              <div className="account-stats">
                <button onClick={() => setListingTab("open")}>
                  <span>
                    <LayoutDashboard size={17} />
                    Tin đang mở
                  </span>
                  <strong>
                    {mine
                      .filter((listing) => listing.status === "open")
                      .length.toString()
                      .padStart(2, "0")}
                  </strong>
                  <small>
                    Linh kiện đang tìm chủ mới
                    <ArrowUpRight size={12} />
                  </small>
                </button>
                <a href="#/tai-khoan?tab=offers">
                  <span>
                    <Tag size={17} />
                    Đề nghị cần xem
                  </span>
                  <strong>
                    {app.offers
                      .filter((offer) => offer.direction === "received" && offer.status === "new")
                      .length.toString()
                      .padStart(2, "0")}
                  </strong>
                  <small>
                    Bắt đầu một cuộc trao đổi
                    <ArrowUpRight size={12} />
                  </small>
                </a>
                <a href="#/tai-khoan?tab=saved">
                  <span>
                    <Bookmark size={17} />
                    Tin đã lưu
                  </span>
                  <strong>{app.saved.length.toString().padStart(2, "0")}</strong>
                  <small>
                    Những mảnh ghép bạn quan tâm
                    <ArrowUpRight size={12} />
                  </small>
                </a>
              </div>
              {app.draft && (
                <div className="draft-banner">
                  <div className="draft-banner-icon">
                    <FileText size={22} />
                  </div>
                  <div>
                    <strong>Bạn có một tin đang viết dở</strong>
                    <span>
                      {app.draft.title || "Tin đăng chưa có tiêu đề"} · Bước {app.draft.step}/5
                    </span>
                  </div>
                  <a href="#/dang-tin" className="btn btn-secondary btn-small">
                    Tiếp tục
                    <ArrowRight size={13} />
                  </a>
                  <button
                    className="icon-button"
                    aria-label="Xóa bản nháp"
                    onClick={() =>
                      app.confirm({
                        title: "Xóa bản nháp?",
                        description: "Nội dung bản nháp này sẽ bị xóa khỏi phiên hiện tại.",
                        label: "Xóa bản nháp",
                        danger: true,
                        onConfirm: () => {
                          app.setDraft(null);
                          app.notify("Đã xóa bản nháp.");
                        },
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
              <div className="panel manage-listings">
                <div className="account-section-heading">
                  <h2>Tin đăng của tôi</h2>
                  <span>{mine.length} tin đăng</span>
                </div>
                <div className="account-content-tabs">
                  {[
                    ["open", "Đang mở"],
                    ["closed", "Đã đóng"],
                    ["hidden", "Đã ẩn"],
                  ].map(([key, label]) => (
                    <button
                      className={listingTab === key ? "active" : ""}
                      key={key}
                      onClick={() => setListingTab(key)}
                    >
                      {label}
                      <span>{mine.filter((listing) => listing.status === key).length}</span>
                    </button>
                  ))}
                </div>
                {mine
                  .filter((listing) => listing.status === listingTab)
                  .map((listing) => (
                    <div className="manage-listing-row" key={listing.id}>
                      <a className="manage-listing-image" href={`#/tin/${listing.id}`}>
                        <img src={listing.image} alt={listing.model} />
                      </a>
                      <div>
                        <a href={`#/tin/${listing.id}`}>
                          <h3>{listing.title}</h3>
                        </a>
                        <span>
                          Giá chào:{" "}
                          <strong>
                            {listing.trade === "sell"
                              ? money(listing.price)
                              : listing.trade === "gift"
                                ? "Tặng lại"
                                : "Thỏa thuận đổi"}
                          </strong>
                        </span>
                        <small>
                          {listing.area} · {listing.time}
                        </small>
                      </div>
                      <span className={`status-badge status-${listing.status}`}>
                        {listing.status === "open"
                          ? "Đang mở"
                          : listing.status === "hidden"
                            ? "Đã ẩn"
                            : "Đã đóng"}
                      </span>
                      {listing.status !== "hidden" && (
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() => changeListing(listing)}
                        >
                          {listing.status === "open" ? (
                            <LockKeyhole size={13} />
                          ) : (
                            <RotateCcw size={13} />
                          )}
                          {listing.status === "open" ? "Đóng tin" : "Mở lại"}
                        </button>
                      )}
                    </div>
                  ))}
                {!mine.some((listing) => listing.status === listingTab) && (
                  <EmptyState
                    icon={<LayoutDashboard size={27} />}
                    title="Chưa có tin trong mục này"
                    description="Những tin phù hợp với trạng thái đã chọn sẽ xuất hiện ở đây."
                    action={
                      <a href="#/dang-tin" className="btn btn-secondary">
                        Tạo một tin mới
                        <Plus size={14} />
                      </a>
                    }
                  />
                )}
              </div>
            </>
          )}
          {tab === "saved" && (
            <>
              <div className="account-section-heading standalone">
                <h2>Những mảnh ghép bạn đã lưu</h2>
                <span>{saved.length} tin</span>
              </div>
              {saved.length ? (
                <div className="product-grid account-saved-grid">
                  {saved.map((listing) => (
                    <ListingCard listing={listing} key={listing.id} />
                  ))}
                </div>
              ) : (
                <div className="panel">
                  <EmptyState
                    icon={<Bookmark size={28} />}
                    title="Giữ lại điều khiến bạn quan tâm"
                    description="Nhấn biểu tượng lưu trên tin đăng để dễ tìm lại những linh kiện bạn thích."
                    action={
                      <a className="btn btn-primary" href="#/cho-pc">
                        Khám phá Chợ PC
                        <ArrowRight size={16} />
                      </a>
                    }
                  />
                </div>
              )}
            </>
          )}
          {tab === "offers" && (
            <div className="panel account-offers">
              <div className="account-section-heading">
                <h2>Đề nghị mua bán</h2>
                <a className="text-link" href="#/hop-thu">
                  Mở hộp thư
                  <ArrowRight size={14} />
                </a>
              </div>
              <div className="table-scroll">
                <table className="account-offers-table">
                  <thead>
                    <tr>
                      <th>Linh kiện / Người trao đổi</th>
                      <th>Giá đề nghị</th>
                      <th>Trạng thái</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {app.offers.map((offer) => (
                      <tr key={offer.id}>
                        <td>
                          <strong>
                            {app.listings.find((listing) => listing.id === offer.listingId)
                              ?.title || "Tin không khả dụng"}
                          </strong>
                          <span>
                            {offer.direction === "received" ? "Nhận từ" : "Gửi đến"}{" "}
                            {offer.person.name}
                          </span>
                        </td>
                        <td>{offer.amount !== null ? money(offer.amount) : "Chưa đề nghị giá"}</td>
                        <td>
                          <span className={`status-badge status-${offer.status}`}>
                            {offerLabels[offer.status]}
                          </span>
                        </td>
                        <td>
                          <a
                            className="icon-button"
                            href={`#/hop-thu/${offer.id}`}
                            aria-label={`Mở hội thoại với ${offer.person.name}`}
                          >
                            <ArrowUpRight size={17} />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!app.offers.length && (
                <EmptyState
                  icon={<Tag size={26} />}
                  title="Chưa có đề nghị"
                  description="Những đề nghị gửi đi hoặc nhận được sẽ hiển thị tại đây."
                />
              )}
            </div>
          )}
          {tab === "posts" && (
            <div className="panel">
              <div className="account-section-heading">
                <h2>Bài viết của tôi</h2>
                <a href="#/tao-bai" className="btn btn-secondary btn-small">
                  <PenLine size={13} />
                  Viết bài mới
                </a>
              </div>
              {myPosts.map((post) => (
                <a href={`#/bai-viet/${post.id}`} className="my-post-row" key={post.id}>
                  <span className="post-topic">{post.topic}</span>
                  <h3>{post.title}</h3>
                  <span>{post.hidden ? "Đang được ẩn" : `${post.commentCount ?? post.comments.length} bình luận`}</span>
                  <ArrowRight size={16} />
                </a>
              ))}
              {!myPosts.length && (
                <EmptyState
                  icon={<PenLine size={28} />}
                  title="Câu chuyện của bạn bắt đầu từ đây"
                  description="Chia sẻ góc máy, một kinh nghiệm hay một câu hỏi với cộng đồng."
                  action={
                    <a href="#/tao-bai" className="btn btn-primary">
                      Viết bài đầu tiên
                      <ArrowRight size={15} />
                    </a>
                  }
                />
              )}
            </div>
          )}
          {tab === "builds" && (
            <div className="panel account-builds">
              <div className="account-section-heading"><h2>Cấu hình PC của bạn</h2><span>{builds.length} cấu hình</span></div>
              <form className="field-row" onSubmit={createBuild}>
                <Field label="Tên cấu hình" htmlFor="build-name"><input id="build-name" value={buildName} onChange={(event) => setBuildName(event.target.value)} maxLength={60} placeholder="Ví dụ: PC gaming tại nhà" /></Field>
                <Field label="Ngân sách (VND)" htmlFor="build-budget"><input id="build-budget" type="number" min="1" value={buildBudget} onChange={(event) => setBuildBudget(event.target.value)} /></Field>
                <Field label="Khu vực" htmlFor="build-area"><select id="build-area" value={buildArea || app.areas[0]?.id || ""} onChange={(event) => setBuildArea(event.target.value)}>{app.areas.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
                <button className="btn btn-primary self-end" type="submit"><Plus size={15} />Tạo cấu hình</button>
              </form>
              {!builds.length && <EmptyState icon={<Box size={26} />} title="Chưa có cấu hình PC" description="Tạo cấu hình rồi chọn linh kiện từ catalog SQL để theo dõi ngân sách." />}
              {builds.map((build) => <section className="account-build-card" key={build.id}>
                <div className="account-section-heading"><div><h3>{build.name}</h3><span>{app.areas.find((item) => item.id === build.areaId)?.name || ""} · Ngân sách {money(Number(build.budget))}</span></div><strong>{money(Number(build.totalPrice || 0))}</strong></div>
                <div className="build-editor-grid">{buildTypes.map((type) => {
                  const options = app.products.filter((product) => type === "TẢN NHIỆT" ? /TẢN|COOLER/i.test(product.type) : product.type.toUpperCase() === type);
                  return <label className="field" key={type}><span>{buildTypeNames[type]}</span><select value={build.components?.[type]?.id || ""} onChange={(event) => void updateBuildComponent(build, type, event.target.value)}><option value="">Chưa chọn</option>{options.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>;
                })}</div>
                <div className="flex flex-wrap items-center gap-3 mt-4"><button className="btn btn-secondary btn-small" onClick={() => void shareBuild(build)}><ArrowUpRight size={14} />Tạo snapshot chia sẻ</button>{shareTokens[build.id] && <a className="text-link" href={`#/build/share/${shareTokens[build.id]}`}>Mở liên kết</a>}<button className="btn btn-ghost btn-small" onClick={() => void revokeBuildShare(build)}>Thu hồi liên kết</button></div>
              </section>)}
            </div>
          )}
          {tab === "settings" && (
            <form className="panel account-settings" onSubmit={saveSettings} noValidate>
              <div className="account-section-heading">
                <h2>Cài đặt tài khoản</h2>
                <Settings size={18} className="muted" />
              </div>
              <div className="settings-body">
                <div className="field-row">
                  <Field label="Tên hiển thị" required htmlFor="profile-name" error={error}>
                    <input
                      id="profile-name"
                      value={name}
                      maxLength={50}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Field>
                  <Field label="Khu vực" htmlFor="profile-area">
                    <select
                      id="profile-area"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                    >
                      {app.areas.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field
                  label="Một chút về bạn"
                  htmlFor="profile-bio"
                  hint="Không chia sẻ số điện thoại, địa chỉ nhà hoặc thông tin nhạy cảm."
                >
                  <textarea
                    id="profile-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={300}
                    rows={4}
                    placeholder="Nhu cầu sử dụng PC, sở thích build của bạn..."
                  />
                </Field>
                <label className="checkbox-label settings-notification">
                  <input
                    type="checkbox"
                    checked={notifications}
                    onChange={(e) => setNotifications(e.target.checked)}
                  />
                  <span>
                    Nhận thông báo về đề nghị trao đổi.
                  </span>
                </label>
                <button className="btn btn-primary" type="submit">
                  Lưu thay đổi
                  <Check size={15} />
                </button>
              </div>
            </form>
          )}
          {!menu.some((item) => item.id === tab) && (
            <div className="panel">
              <EmptyState
                icon={<Settings size={28} />}
                title="Không tìm thấy mục này"
                description="Hãy chọn một mục ở menu tài khoản."
                action={
                  <a href="#/tai-khoan" className="btn btn-primary">
                    Về tin đăng của tôi
                  </a>
                }
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
