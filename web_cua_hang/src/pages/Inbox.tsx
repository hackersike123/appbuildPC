import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Info,
  LogIn,
  MessageCircle,
  MessageSquare,
  Search,
  Send,
  Tag,
  X,
} from "lucide-react";
import { money, offerLabels } from "../data";
import { api, body } from "../api";
import { navigate, useApp } from "../context";
import { Avatar, Breadcrumb, EmptyState, Field, Modal, PageHeading } from "../components/ui";
import type { OfferStatus } from "../types";

export default function Inbox({ id }: { id?: string }) {
  const app = useApp();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const [message, setMessage] = useState("");
  const [propose, setPropose] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const messageRef = useRef<HTMLDivElement>(null);
  const activeOffer =
    app.offers.find((offer) => offer.id === id) || (!id ? app.offers[0] : undefined);
  const listing = app.listings.find((item) => item.id === activeOffer?.listingId);
  const conversations = app.offers.filter(
    (offer) =>
      (tab === "all" ||
        (tab === "new" ? offer.status === "new" : ["closed", "rejected"].includes(offer.status))) &&
      `${offer.person.name} ${app.listings.find((item) => item.id === offer.listingId)?.title}`
        .toLocaleLowerCase("vi")
        .includes(query.toLocaleLowerCase("vi")),
  );
  useEffect(() => {
    setMessage("");
    setPropose(false);
  }, [activeOffer?.id]);
  useEffect(() => {
    if (messageRef.current) messageRef.current.scrollTop = messageRef.current.scrollHeight;
  }, [activeOffer?.messages.length, activeOffer?.id]);
  if (!app.loggedIn)
    return (
      <div className="container page-shell">
        <Breadcrumb items={[{ label: "Hộp thư" }]} />
        <EmptyState
          icon={<LogIn size={28} />}
          title="Đăng nhập để mở hộp thư"
          description="Hội thoại và đề nghị mua bán được gắn với tài khoản của bạn."
          action={
            <button className="btn btn-primary" onClick={app.openAuth}>
              Đăng nhập
            </button>
          }
        />
      </div>
    );
  const terminal = activeOffer && ["closed", "rejected"].includes(activeOffer.status);
  function changeStatus(status: OfferStatus) {
    if (!activeOffer) return;
    const text =
      status === "accepted"
        ? "Chấp nhận đề nghị"
        : status === "rejected"
          ? "Từ chối đề nghị"
          : "Đóng trao đổi";
    app.confirm({
      title: `${text}?`,
      description:
        status === "accepted"
          ? "Chấp nhận chỉ cập nhật trạng thái để hai bên tiếp tục trao đổi. Không tạo đơn hàng, thanh toán hoặc cam kết bảo hành."
          : "Trạng thái sẽ được cập nhật cho cuộc trao đổi này. Tin đăng gốc không tự động thay đổi.",
      label: `Xác nhận ${status === "accepted" ? "chấp nhận" : status === "rejected" ? "từ chối" : "đóng"}`,
      danger: status !== "accepted",
      onConfirm: async () => {
        try {
          const updated = await api<import("../types").Offer>(`marketplace/offers/${encodeURIComponent(activeOffer.id)}/status`, { method: "PATCH", body: body({ status }) });
          app.setOffers((previous) => previous.map((offer) => offer.id === updated.id ? updated : offer));
          app.notify(`Đã cập nhật: ${offerLabels[status].toLocaleLowerCase("vi")}.`);
        } catch (error) { app.notify(error instanceof Error ? error.message : "Không cập nhật được đề nghị.", true); }
      },
    });
  }
  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    if (!app.requireAuth()) return;
    if (!message.trim() || !activeOffer || terminal) return;
    try {
      const updated = await api<import("../types").Offer>(`marketplace/offers/${encodeURIComponent(activeOffer.id)}/messages`, { method: "POST", body: body({ text: message.trim() }) });
      app.setOffers((previous) => previous.map((offer) => offer.id === updated.id ? updated : offer));
      setMessage("");
    } catch (error) { app.notify(error instanceof Error ? error.message : "Không gửi được tin nhắn.", true); }
  }
  return (
    <div className="container page-shell inbox-page">
      <Breadcrumb items={[{ label: "Hộp thư marketplace" }]} />
      <PageHeading title="Hộp thư của bạn" description="Mỗi cuộc trao đổi, một mảnh ghép mới.">
        <span className="inbox-private-note">
          <MessageCircle size={15} />
          Trao đổi gắn với từng tin đăng
        </span>
      </PageHeading>
      <div className={`inbox-layout panel ${id ? "inbox-has-selection" : ""}`}>
        <aside className="conversation-sidebar">
          <div className="conversation-sidebar-head">
            <h2>
              Hội thoại <span>{app.offers.length}</span>
            </h2>
            <div className="conversation-search">
              <Search size={15} />
              <input
                aria-label="Tìm hội thoại"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm người hoặc linh kiện..."
              />
            </div>
            <div className="conversation-tabs">
              {[
                ["all", "Tất cả"],
                ["new", "Mới"],
                ["closed", "Đã đóng"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={tab === key ? "active" : ""}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="conversation-list">
            {conversations.map((offer) => {
              const item = app.listings.find((other) => other.id === offer.listingId);
              return (
                <a
                  className={`conversation-row ${activeOffer?.id === offer.id ? "active" : ""}`}
                  href={`#/hop-thu/${offer.id}`}
                  key={offer.id}
                >
                  <Avatar person={offer.person} />
                  <div>
                    <strong>
                      {offer.person.name}
                      {offer.status === "new" && <i />}
                    </strong>
                    <span>{item?.title || "Tin không còn khả dụng"}</span>
                    <small>{offerLabels[offer.status]}</small>
                  </div>
                  <ChevronRight size={13} />
                </a>
              );
            })}
            {!conversations.length && (
              <div className="conversation-no-results">
                <Search size={23} />
                <p>Không tìm thấy hội thoại.</p>
                <button
                  onClick={() => {
                    setQuery("");
                    setTab("all");
                  }}
                >
                  Xóa bộ lọc
                </button>
              </div>
            )}
          </div>
        </aside>
        {activeOffer && listing ? (
          <>
            <section className="chat-panel">
              <header className="chat-header">
                <a
                  href="#/hop-thu"
                  className="icon-button inbox-mobile-back"
                  aria-label="Quay lại hội thoại"
                >
                  <ArrowLeft size={18} />
                </a>
                <Avatar person={activeOffer.person} />
                <div>
                  <h2>{activeOffer.person.name}</h2>
                  <span>Thành viên cộng đồng PCBuild</span>
                </div>
                <span className={`status-badge status-${activeOffer.status}`}>
                  {offerLabels[activeOffer.status]}
                </span>
              </header>
              <a className="chat-product" href={`#/tin/${listing.id}`}>
                <img src={listing.image} alt="" />
                <div>
                  <strong>{listing.title}</strong>
                  <span>
                    Giá chào:{" "}
                    {listing.trade === "sell"
                      ? money(listing.price)
                      : listing.trade === "gift"
                        ? "Tặng lại"
                        : "Thỏa thuận đổi"}
                  </span>
                </div>
                <ArrowRight size={15} />
              </a>
              <div className="chat-messages" ref={messageRef} aria-live="polite">
                <div className="chat-date">CUỘC TRAO ĐỔI MẪU</div>
                <div className="chat-safety">
                  <ShieldNotice />
                  Không chia sẻ OTP, không chuyển tiền khi chưa kiểm tra.
                </div>
                {!activeOffer.messages.length && (
                  <div className="chat-start">
                    <MessageSquare size={32} />
                    <h3>Bắt đầu bằng một lời chào.</h3>
                    <p>Hỏi thêm về tình trạng và cách xem linh kiện nhé.</p>
                  </div>
                )}
                {activeOffer.messages.map((msg) =>
                  msg.system ? (
                    <div className="system-message" key={msg.id}>
                      <Check size={12} />
                      {msg.text}
                    </div>
                  ) : (
                    <div className={`message-row ${msg.own ? "own" : ""}`} key={msg.id}>
                      {!msg.own && <Avatar person={activeOffer.person} size="small" />}
                      <div>
                        <div className="message-bubble">{msg.text}</div>
                        <span className="message-time">
                          {msg.own ? "Bạn · " : ""}
                          {msg.time}
                        </span>
                      </div>
                    </div>
                  ),
                )}
              </div>
              {terminal ? (
                <div className="chat-closed">
                  <CircleAlert size={15} />
                  Cuộc trao đổi {offerLabels[activeOffer.status].toLocaleLowerCase("vi")}. Bạn không
                  thể gửi thêm tin nhắn.
                </div>
              ) : (
                <form className="chat-input-form" onSubmit={sendMessage}>
                  <input
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={2000}
                    aria-label="Nội dung tin nhắn"
                    placeholder="Viết lời nhắn của bạn..."
                  />
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={!message.trim()}
                    aria-label="Gửi tin nhắn"
                  >
                    <Send size={17} />
                  </button>
                </form>
              )}
            </section>
            <aside className="offer-sidebar">
              <h2>Thông tin đề nghị</h2>
              <div className="offer-listing-image">
                <img src={listing.image} alt={listing.model} />
              </div>
              <a className="offer-listing-title" href={`#/tin/${listing.id}`}>
                {listing.title}
                <ArrowRight size={14} />
              </a>
              <dl className="offer-details">
                <div>
                  <dt>Giá chào của người bán</dt>
                  <dd>
                    {listing.trade === "sell"
                      ? money(listing.price)
                      : listing.trade === "gift"
                        ? "Tặng lại"
                        : "Thỏa thuận đổi"}
                  </dd>
                </div>
                <div className="offer-amount-row">
                  <dt>
                    {activeOffer.direction === "sent" ? "Giá bạn đề nghị" : "Giá người mua đề nghị"}
                  </dt>
                  <dd>
                    {activeOffer.amount !== null ? money(activeOffer.amount) : "Chưa đề nghị giá"}
                  </dd>
                </div>
                <div>
                  <dt>Trạng thái</dt>
                  <dd>
                    <span className={`status-badge status-${activeOffer.status}`}>
                      {offerLabels[activeOffer.status]}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Hướng đề nghị</dt>
                  <dd>{activeOffer.direction === "sent" ? "Bạn gửi đi" : "Bạn nhận được"}</dd>
                </div>
              </dl>
              {!terminal && (
                <div className="offer-actions">
                  {activeOffer.direction === "received" &&
                  !["accepted"].includes(activeOffer.status) &&
                  activeOffer.amount !== null ? (
                    <>
                      <button
                        className="btn btn-primary w-full"
                        onClick={() => changeStatus("accepted")}
                      >
                        <Check size={15} />
                        Chấp nhận đề nghị
                      </button>
                      <button
                        className="btn btn-secondary w-full"
                        onClick={() => changeStatus("rejected")}
                      >
                        <X size={15} />
                        Từ chối
                      </button>
                    </>
                  ) : activeOffer.amount === null && listing.trade === "sell" ? (
                    <button
                      className="btn btn-primary w-full"
                      onClick={() => {
                        setAmount(String(listing.price));
                        setError("");
                        setPropose(true);
                      }}
                    >
                      <Tag size={15} />
                      Gửi đề nghị giá
                    </button>
                  ) : (
                    <p className="offer-waiting">
                      {activeOffer.status === "accepted"
                        ? "Hai bên đã chấp nhận đề nghị và có thể tiếp tục thống nhất chi tiết."
                        : "Đang chờ người nhận phản hồi. Bạn vẫn có thể tiếp tục nhắn tin."}
                    </p>
                  )}
                  <button className="btn btn-ghost w-full" onClick={() => changeStatus("closed")}>
                    {activeOffer.direction === "sent" && activeOffer.status === "new"
                      ? "Thu hồi & đóng đề nghị"
                      : "Đóng cuộc trao đổi"}
                  </button>
                </div>
              )}
              <div className="offer-disclaimer">
                <Info size={16} />
                <p>
                  Trạng thái đề nghị không xác nhận thanh toán hoặc hoàn tất giao dịch. PCBuild
                  không xử lý tiền trong MVP.
                </p>
              </div>
            </aside>
          </>
        ) : (
          <div className="inbox-no-selection">
            <EmptyState
              icon={<MessageSquare size={30} />}
              title={id ? "Không tìm thấy hội thoại" : "Một lời chào, một kết nối mới"}
              description="Chọn hội thoại ở bên trái hoặc tìm linh kiện bạn quan tâm trong Chợ PC."
              action={
                <a className="btn btn-primary" href="#/cho-pc">
                  Khám phá Chợ PC
                  <ArrowRight size={16} />
                </a>
              }
            />
          </div>
        )}
      </div>
      <p className="inbox-demo-note"><Info size={13} />Tin nhắn riêng chỉ hiển thị với hai bên trong cuộc trao đổi.</p>
      {propose && activeOffer && (
        <Modal title="Gửi đề nghị giá" onClose={() => setPropose(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!app.requireAuth()) {
                setPropose(false);
                return;
              }
              if (Number(amount) <= 0 || !Number.isFinite(Number(amount))) {
                setError("Vui lòng nhập giá lớn hơn 0 ₫.");
                return;
              }
              void api<import("../types").Offer>(`marketplace/offers/${encodeURIComponent(activeOffer.id)}/counter-offer`, { method: "PATCH", body: body({ amount: Number(amount) }) })
                .then((updated) => { app.setOffers((previous) => previous.map((offer) => offer.id === updated.id ? updated : offer)); setPropose(false); app.notify("Đã gửi đề nghị giá."); })
                .catch((failure) => setError(failure instanceof Error ? failure.message : "Không gửi được đề nghị giá."));
            }}
          >
            <Field label="Giá đề nghị (VND)" htmlFor="chat-offer-amount" required error={error}>
              <input
                id="chat-offer-amount"
                type="number"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <p className="modal-copy">
              Đề nghị để hai bên trao đổi, không tạo đơn hàng hay thanh toán.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setPropose(false)}>
                Hủy
              </button>
              <button className="btn btn-primary">
                Gửi đề nghị
                <Send size={15} />
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function ShieldNotice() {
  return <Info size={12} />;
}
