import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  CircleAlert,
  Expand,
  Flag,
  Image,
  Info,
  MapPin,
  MessageSquare,
  Send,
  Shield,
  Tag,
} from "lucide-react";
import { categories, money, offerLabels } from "../data";
import { api, body } from "../api";
import { navigate, useApp } from "../context";
import { ListingCard, Price } from "../components/ListingCard";
import {
  Avatar,
  BackLink,
  Breadcrumb,
  EmptyState,
  Field,
  Modal,
  Spinner,
  TextLink,
} from "../components/ui";
import type { Listing, Offer } from "../types";

export default function ListingDetail({ id }: { id: string }) {
  const app = useApp();
  const setListings = app.setListings;
  const [remoteListing, setRemoteListing] = useState<Listing | null>(null);
  const listing = app.listings.find((item) => item.id === id) || remoteListing;
  const [offerOpen, setOfferOpen] = useState(false);
  const [amount, setAmount] = useState(listing ? String(listing.price || "") : "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  useEffect(() => {
    if (listing) return;
    let active = true;
    void api<Listing>(`marketplace/listings/${encodeURIComponent(id)}`)
      .then((item) => { if (active) { setRemoteListing(item); setListings((previous) => [item, ...previous.filter((entry) => entry.id !== item.id)]); } })
      .catch(() => { if (active) setRemoteListing(null); });
    return () => { active = false; };
  }, [id, listing, setListings]);
  if (!listing || listing.status === "hidden")
    return (
      <div className="container page-shell">
        <Breadcrumb
          items={[{ label: "Chợ PC", href: "#/cho-pc" }, { label: "Tin không khả dụng" }]}
        />
        <EmptyState
          icon={<CircleAlert size={28} />}
          title={listing ? "Tin đăng đang được ẩn" : "Không tìm thấy tin đăng"}
          description={
            listing
              ? "Nội dung đang được điều phối viên xem xét. Bạn có thể tiếp tục khám phá các tin khác."
              : "Tin có thể đã bị gỡ hoặc đường dẫn không còn chính xác."
          }
          action={
            <a href="#/cho-pc" className="btn btn-primary">
              Khám phá Chợ PC
              <ArrowRight size={16} />
            </a>
          }
        />
      </div>
    );
  const item: Listing = listing;
  const isMine = Boolean(app.loggedIn && item.seller.id === app.user.id);
  const isOpen = item.status === "open";
  const related = app.listings
    .filter((other) => other.id !== item.id && other.status === "open")
    .sort((a, b) => Number(b.category === item.category) - Number(a.category === item.category))
    .slice(0, 4);
  const saved = app.saved.includes(id);
  async function startConversation() {
    if (!app.requireAuth() || !isOpen) return;
    const existing = app.offers.find(
      (offer) =>
        offer.listingId === id &&
        offer.direction === "sent" &&
        !["closed", "rejected"].includes(offer.status),
    );
    if (existing) {
      navigate(`/hop-thu/${existing.id}`);
      return;
    }
    try {
      const offer = await api<Offer>(`marketplace/listings/${encodeURIComponent(id)}/offers`, {
        method: "POST", body: body({ type: "message", message: "Chào bạn, mình quan tâm linh kiện này. Mình có thể trao đổi thêm không?" }),
      });
      app.setOffers((previous) => [offer, ...previous.filter((item) => item.id !== offer.id)]);
      navigate(`/hop-thu/${offer.id}`);
    } catch (error) { app.notify(error instanceof Error ? error.message : "Không mở được hội thoại.", true); }
  }
  function submitOffer(event: React.FormEvent) {
    event.preventDefault();
    if (!app.requireAuth()) {
      setOfferOpen(false);
      return;
    }
    if (item.trade === "sell" && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) {
      setError("Vui lòng nhập giá đề nghị lớn hơn 0 ₫.");
      return;
    }
    if (message.length > 1500) {
      setError("Lời nhắn tối đa 1.500 ký tự.");
      return;
    }
    setError("");
    const offerType = item.trade === "sell" ? "buy" : item.trade === "trade" ? "trade" : "message";
    const offerMessage = message.trim() || `Chào bạn, mình quan tâm tin ${item.trade === "gift" ? "tặng lại" : "trao đổi"} này. Mình có thể trao đổi thêm không?`;
    setSending(true);
    void api<Offer>(`marketplace/listings/${encodeURIComponent(id)}/offers`, {
      method: "POST",
      body: body({ type: offerType, amount: item.trade === "sell" ? Number(amount) : null, tradeDetails: item.trade === "trade" ? offerMessage : null, message: offerMessage }),
    }).then((offer) => {
      app.setOffers((previous) => [offer, ...previous.filter((item) => item.id !== offer.id)]);
      setSending(false);
      setOfferOpen(false);
      app.notify("Đã gửi đề nghị. Bạn có thể tiếp tục trao đổi trong hộp thư.");
      navigate(`/hop-thu/${offer.id}`);
    }).catch((failure) => {
      setSending(false);
      setError(failure instanceof Error ? failure.message : "Không gửi được đề nghị.");
    });
  }
  return (
    <div className="container page-shell listing-detail-page">
      <Breadcrumb
        items={[
          { label: "Chợ PC", href: "#/cho-pc" },
          {
            label:
              categories.find((category) => category.id === item.category)?.name || "Linh kiện",
            href: `#/cho-pc?category=${item.category}`,
          },
          { label: item.model },
        ]}
      />
      {!isOpen && (
        <div className="notice notice-warning">
          <CircleAlert size={18} />
          <span>
            <strong>Tin đăng đã đóng.</strong> Bạn vẫn có thể xem thông tin, nhưng không thể gửi đề
            nghị hoặc bắt đầu hội thoại mới.
          </span>
          <a href="#/cho-pc" className="text-link ml-auto">
            Xem tin khác
            <ArrowRight size={14} />
          </a>
        </div>
      )}
      <div className="detail-layout">
        <div className="detail-left">
          <div className="detail-gallery panel">
            <button
              className="main-product-image"
              aria-label="Phóng to ảnh linh kiện"
              onClick={() => setImageOpen(true)}
            >
              <img src={item.images[activeImage] || item.image} alt={item.model} />
              <span className="gallery-expand">
                <Expand size={17} />
              </span>
              <span className="gallery-count">
                <Image size={13} />
                {activeImage + 1} / {item.images.length}
              </span>
            </button>
            <div className="gallery-thumbnails">
              {item.images.map((image, index) => (
                <button
                  key={index}
                  aria-label={`Xem ảnh ${index + 1}`}
                  className={activeImage === index ? "active" : ""}
                  onClick={() => setActiveImage(index)}
                >
                  <img src={image} alt={`Ảnh ${index + 1} của ${item.model}`} />
                </button>
              ))}
              <span>
                Ảnh minh họa linh kiện
                <br />
                <small>Thông tin do người bán cung cấp</small>
              </span>
            </div>
          </div>
          <section className="panel panel-padding detail-description">
            <h2 className="panel-title">Thông tin linh kiện</h2>
            <dl className="spec-grid">
              <div>
                <dt>Model người bán khai báo</dt>
                <dd>{item.model}</dd>
              </div>
              <div>
                <dt>Tình trạng khai báo</dt>
                <dd>{item.condition === "used" ? "Đã qua sử dụng" : "Chưa sử dụng"}</dd>
              </div>
              <div>
                <dt>Khu vực</dt>
                <dd>{item.area}</dd>
              </div>
              <div>
                <dt>Hình thức</dt>
                <dd>
                  {item.trade === "sell"
                    ? "Cần bán"
                    : item.trade === "trade"
                      ? "Trao đổi linh kiện"
                      : "Tặng lại cộng đồng"}
                </dd>
              </div>
            </dl>
            <div className="catalog-reference">
              <Info size={15} />
              <div>
                <strong>SKU catalog tham chiếu</strong>
                <p>
                  {item.catalog
                    ? `${item.catalog} — do người bán chủ động chọn.`
                    : "Người bán chưa chọn SKU catalog. Thông tin trên là nội dung tự khai báo."}
                </p>
              </div>
            </div>
            <h2 className="panel-title description-title">Mô tả từ người bán</h2>
            <p className="description-text">{item.description}</p>
          </section>
        </div>
        <aside className="detail-right">
          <div className="detail-summary panel panel-padding">
            <div className="detail-topline">
              <span className={`status-badge ${isOpen ? "status-open" : "status-closed"}`}>
                <span className="live-dot" />
                {isOpen ? "Tin đang mở" : "Tin đã đóng"}
              </span>
              <span>#{id.slice(0, 12).toUpperCase()}</span>
            </div>
            <h1>{item.title}</h1>
            <div className="detail-subtitle">
              <MapPin size={14} />
              {item.area}
              <span>·</span>
              {item.time}
            </div>
            <Price listing={item} large />
            <div className="reference-price">
              <span>
                Giá thị trường tham khảo
                <Info size={12} />
              </span>
              <strong>Chưa có giá tham khảo</strong>
            </div>
            <div className="detail-main-actions">
              {isMine ? (
                <>
                  <div className="own-listing-label">
                    <Check size={14} />
                    Đây là tin đăng của bạn
                  </div>
                  <a href="#/tai-khoan" className="btn btn-primary w-full">
                    Quản lý tin đăng
                    <ArrowUpRight size={16} />
                  </a>
                  {isOpen && (
                    <button
                      className="btn btn-secondary w-full"
                      onClick={() =>
                        app.confirm({
                          title: "Đóng tin đăng này?",
                          description:
                            "Tin sẽ không nhận đề nghị mới. Bạn có thể mở lại từ tài khoản của mình.",
                          label: "Xác nhận đóng tin",
                          onConfirm: () => {
                            void api<Listing>(`marketplace/listings/${encodeURIComponent(id)}`, { method: "PATCH", body: body({ status: "closed" }) })
                              .then((updated) => { app.setListings((previous) => previous.map((other) => other.id === id ? updated : other)); app.notify("Đã đóng tin đăng."); })
                              .catch((failure) => app.notify(failure instanceof Error ? failure.message : "Không cập nhật được tin đăng.", true));
                          },
                        })
                      }
                    >
                      Đóng tin đăng
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    className="btn btn-primary w-full"
                    disabled={!isOpen}
                    onClick={() => {
                      if (app.requireAuth()) setOfferOpen(true);
                    }}
                  >
                    <Tag size={17} />
                    {item.trade === "gift"
                      ? "Gửi đề nghị nhận"
                      : item.trade === "trade"
                        ? "Đề nghị trao đổi"
                        : "Gửi đề nghị"}
                    <ArrowRight size={16} />
                  </button>
                  <button
                    className="btn btn-secondary w-full"
                    disabled={!isOpen}
                    onClick={startConversation}
                  >
                    <MessageSquare size={17} />
                    Nhắn cho người bán
                  </button>
                </>
              )}
              <button
                className={`btn btn-ghost w-full ${saved ? "mint" : ""}`}
                aria-pressed={saved}
                onClick={() => app.toggleSaved(id)}
              >
                <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
                {saved ? "Đã lưu tin đăng" : "Lưu tin để xem sau"}
              </button>
            </div>
            <div className="detail-price-note">
              <Info size={13} />
              <span>
                Giá chào do người bán tự đặt. Gửi đề nghị không phát sinh giao dịch hay thanh toán.
              </span>
            </div>
          </div>
          <div className="seller-panel panel panel-padding">
            <div className="seller-panel-heading">
              <Avatar person={item.seller} size="large" />
              <div>
                <span>NGƯỜI ĐĂNG</span>
                <h3>{item.seller.name}</h3>
                <small>
                  <MapPin size={11} />
                  {item.seller.area}
                </small>
              </div>
            </div>
            <p>Thông tin và tình trạng linh kiện do người đăng tự khai báo.</p>
            <button
              className="report-link"
              onClick={() => app.openReport({ id, type: "listing", title: item.title })}
            >
              <Flag size={13} />
              Báo cáo tin đăng
            </button>
          </div>
          <div className="safety-note">
            <Shield size={21} />
            <div>
              <h3>Trao đổi kỹ. Kiểm tra trực tiếp.</h3>
              <p>
                Hãy hỏi thêm ảnh thực tế, thống nhất tình trạng và kiểm tra linh kiện trước khi
                quyết định.
              </p>
              <button
                onClick={() =>
                  app.showInfo(
                    "Lưu ý khi trao đổi",
                    "Không chia sẻ mã OTP hoặc thông tin tài chính. Hãy chủ động kiểm tra linh kiện và danh tính người trao đổi.\n\nPCBuild không thu tiền cọc, không giữ tiền và không có checkout. Không có bảo đảm về tình trạng, đánh giá hoặc tương thích linh kiện.",
                  )
                }
              >
                Xem lưu ý an toàn
                <ArrowUpRight size={12} />
              </button>
            </div>
          </div>
        </aside>
      </div>
      <section className="related-listings">
        <div className="section-heading">
          <h2>Có thể bạn cũng đang tìm</h2>
          <TextLink href={`#/cho-pc?category=${item.category}`}>Xem cùng danh mục</TextLink>
        </div>
        <div className="product-grid">
          {related.map((other) => (
            <ListingCard listing={other} key={other.id} />
          ))}
        </div>
      </section>
      <BackLink />
      {imageOpen && (
        <Modal title={item.model} onClose={() => setImageOpen(false)} wide>
          <img
            className="lightbox-image"
            src={item.images[activeImage] || item.image}
            alt={item.model}
          />
          <p className="field-hint text-center mt-4">
            Ảnh {activeImage + 1} / {item.images.length}
          </p>
        </Modal>
      )}
      {offerOpen && (
        <Modal
          title={item.trade === "sell" ? "Gửi đề nghị cho người bán" : "Kết nối với người đăng"}
          onClose={() => {
            if (!sending) setOfferOpen(false);
          }}
        >
          <div className="offer-product-mini">
            <img src={item.image} alt="" />
            <div>
              <h3>{item.title}</h3>
              <span>
                Giá chào:{" "}
                {item.trade === "sell"
                  ? money(item.price)
                  : item.trade === "gift"
                    ? "Tặng lại"
                    : "Thỏa thuận đổi"}
              </span>
            </div>
          </div>
          <form onSubmit={submitOffer}>
            {item.trade === "sell" && (
              <Field
                label="Giá bạn muốn đề nghị (VND)"
                required
                error={error}
                htmlFor="offer-amount"
              >
                <input
                  id="offer-amount"
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Nhập giá đề nghị"
                  autoComplete="off"
                />
              </Field>
            )}
            <Field
              label={
                item.trade === "trade"
                  ? "Linh kiện bạn muốn trao đổi & lời nhắn"
                  : "Lời nhắn cho người bán"
              }
              htmlFor="offer-message"
              hint="Không gửi thông tin nhạy cảm hoặc chuyển tiền khi chưa kiểm tra."
            >
              <textarea
                id="offer-message"
                rows={4}
                maxLength={1500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Chào bạn, mình quan tâm linh kiện này. Mình có thể hẹn xem trực tiếp không?"
              />
            </Field>
            <div className="notice">
              <Info size={17} />
              <span>
                Đề nghị chỉ để trao đổi giữa hai bên, không tạo đơn hàng, thanh toán hay cam kết mua
                bán.
              </span>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={sending}
                onClick={() => setOfferOpen(false)}
              >
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? (
                  <Spinner label="Đang gửi đề nghị..." />
                ) : (
                  <>
                    <Send size={15} />
                    Gửi đề nghị
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
