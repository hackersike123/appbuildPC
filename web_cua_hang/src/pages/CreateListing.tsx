import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCheck,
  CircleCheck,
  FileText,
  Gift,
  ImagePlus,
  Info,
  LogIn,
  MapPin,
  Save,
  Tag,
  UploadCloud,
  X,
} from "lucide-react";
import { categories, money } from "../data";
import { api, body, uploadListingImage } from "../api";
import { navigate, useApp } from "../context";
import { CategoryIcon } from "../components/ListingCard";
import {
  Breadcrumb,
  EmptyState,
  Field,
  PageHeading,
  Spinner,
  StepIndicator,
} from "../components/ui";
import type { Listing, ListingDraft, TradeType } from "../types";

const steps = [
  "Loại tin & danh mục",
  "Thông tin linh kiện",
  "Giá, khu vực & ảnh",
  "Xem trước tin đăng",
  "Xác nhận & đăng tin",
];
const descriptions = [
  "Bạn muốn tìm chủ mới cho linh kiện theo cách nào?",
  "Thông tin rõ ràng giúp cuộc trao đổi bắt đầu thuận lợi hơn.",
  "Một mức giá chào rõ ràng và ảnh thật sẽ giúp người xem hiểu hơn.",
  "Kiểm tra lại thông tin trước khi chia sẻ với cộng đồng.",
  "Chỉ còn một bước để linh kiện của bạn bắt đầu hành trình mới.",
];
const blankDraft: ListingDraft = {
  trade: "sell",
  category: "",
  title: "",
  model: "",
  condition: "used",
  description: "",
  price: "",
  area: "",
  images: [],
  imageIds: [],
  catalog: "",
  step: 1,
};

export default function CreateListing() {
  const app = useApp();
  const [form, setForm] = useState<ListingDraft>(app.draft || blankDraft);
  const [step, setStep] = useState(app.draft?.step || 1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [linkCatalog, setLinkCatalog] = useState(!!app.draft?.catalog);
  const [accurate, setAccurate] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const update = <K extends keyof ListingDraft>(key: K, value: ListingDraft[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: "" }));
  };
  if (!app.loggedIn)
    return (
      <div className="container page-shell">
        <Breadcrumb items={[{ label: "Đăng tin" }]} />
        <EmptyState
          icon={<LogIn size={28} />}
          title="Đăng nhập để bắt đầu đăng tin"
          description="Đăng nhập để lưu bản nháp và tạo tin đăng trên Chợ PC."
          action={
            <button className="btn btn-primary" onClick={app.openAuth}>
              Đăng nhập
              <ArrowRight size={16} />
            </button>
          }
        />
      </div>
    );
  if (published)
    return (
      <div className="container page-shell">
        <div className="publish-success panel">
          <div className="success-ring">
            <CheckCheck size={38} />
          </div>
          <div className="eyebrow">LINH KIỆN ĐÃ SẴN SÀNG KẾT NỐI</div>
          <h1>Tin của bạn đã lên sóng.</h1>
          <p>
            Tin đăng đã được lưu trên PCBuild và sẽ xuất hiện trong Chợ PC.
          </p>
          <div className="publish-summary">
            <img src={form.images[0]} alt={form.model} />
            <div>
              <strong>{form.title}</strong>
              <span>
                Giá chào:{" "}
                {form.trade === "gift"
                  ? "Tặng lại"
                  : form.trade === "trade" && !form.price
                    ? "Thỏa thuận đổi"
                    : money(Number(form.price))}
              </span>
              <small>
                <MapPin size={12} />
                {app.areas.find((area) => area.id === form.area)?.name || "Chưa chọn khu vực"}
              </small>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <a className="btn btn-primary" href={`#/tin/${published}`}>
              Xem tin vừa đăng
              <ArrowRight size={16} />
            </a>
            <a className="btn btn-secondary" href="#/tai-khoan">
              Quản lý tin của tôi
            </a>
          </div>
        </div>
      </div>
    );
  function validate() {
    const next: Record<string, string> = {};
    if (step === 1 && !form.category) next.category = "Vui lòng chọn một danh mục cho linh kiện.";
    if (step === 2) {
      if (form.title.trim().length < 6) next.title = "Tiêu đề cần ít nhất 6 ký tự.";
      if (form.model.trim().length < 2) next.model = "Vui lòng nhập model linh kiện.";
      if (form.description.trim().length < 20)
        next.description = "Mô tả cần ít nhất 20 ký tự để người xem hiểu rõ tình trạng.";
    }
    if (step === 3) {
      if (
        form.trade === "sell" &&
        (!form.price || !Number.isFinite(Number(form.price)) || Number(form.price) <= 0)
      )
        next.price = "Giá chào phải lớn hơn 0 ₫.";
      if (form.price && Number(form.price) < 0) next.price = "Giá chào không được âm.";
      if (!form.area) next.area = "Vui lòng chọn khu vực trao đổi.";
      if (!form.images.length)
        next.images = "Cần tải lên ít nhất 1 ảnh thật của linh kiện.";
    }
    if (step === 5 && (!accurate || !understood))
      next.confirmation = "Vui lòng xác nhận cả hai nội dung trước khi đăng.";
    setErrors(next);
    return !Object.keys(next).length;
  }
  async function publish() {
    setPublishing(true);
    try {
      const listing = await api<Listing>("marketplace/listings", {
        method: "POST",
        body: body({
          title: form.title.trim(), model: form.model.trim(), category: form.category,
          condition: form.condition, trade: form.trade, price: form.trade === "gift" ? 0 : Number(form.price || 0),
          areaId: form.area, description: form.description.trim(), catalog: linkCatalog ? form.catalog || null : null,
          imageIds: form.imageIds || [],
        }),
      });
      app.setListings((previous) => [listing, ...previous.filter((item) => item.id !== listing.id)]);
      app.setDraft(null);
      setPublished(listing.id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      app.notify(error instanceof Error ? error.message : "Không đăng được tin.", true);
    } finally { setPublishing(false); }
  }
  function next(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    if (step < 5) {
      setStep(step + 1);
      window.scrollTo({ top: 120, behavior: "smooth" });
    } else
      app.confirm({
        title: "Đăng tin lên Chợ PC?",
        description:
          "Tin đăng sẽ hiển thị công khai. PCBuild không tạo đơn hàng, thanh toán hoặc cam kết bảo hành.",
        label: "Xác nhận đăng tin",
        onConfirm: publish,
      });
  }
  async function upload(files: FileList | null) {
    if (!files) return;
    const selected = Array.from(files);
    if (selected.length + form.images.length > 6) {
      setErrors({ images: "Bạn có thể chọn tối đa 6 ảnh." });
      return;
    }
    if (selected.some((file) => !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024)) {
      setErrors({ images: "Chỉ nhận file ảnh, tối đa 5 MB mỗi ảnh." });
      return;
    }
    setUploading(true);
    try {
      const uploaded = await Promise.all(selected.map(uploadListingImage));
      setForm((previous) => ({
        ...previous,
        images: [...previous.images, ...uploaded.map((image) => image.url)],
        imageIds: [...(previous.imageIds || []), ...uploaded.map((image) => image.id)],
      }));
      setErrors((previous) => ({ ...previous, images: "" }));
    } catch (error) {
      app.notify(error instanceof Error ? error.message : "Không tải được ảnh. Vui lòng thử lại.", true);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  return (
    <div className="container page-shell create-listing-page">
      <Breadcrumb items={[{ label: "Chợ PC", href: "#/cho-pc" }, { label: "Đăng tin mới" }]} />
      <PageHeading
        title="Cho linh kiện một hành trình mới"
        description="Bán, trao đổi hoặc tặng lại — bắt đầu bằng một tin đăng rõ ràng."
      >
        <button
          className="btn btn-secondary"
          disabled={publishing || uploading}
          onClick={() => {
            app.setDraft({ ...form, step });
            app.notify("Đã lưu nháp trong phiên. Bạn có thể tiếp tục từ tài khoản.");
          }}
        >
          <Save size={16} />
          Lưu bản nháp
        </button>
      </PageHeading>
      <div className="wizard-layout">
        <aside className="wizard-sidebar">
          <StepIndicator current={step} labels={steps} />
          <div className="wizard-tip">
            <Info size={19} />
            <h3>Thông tin thật, kết nối tốt.</h3>
            <p>Mô tả rõ tình trạng, chụp ảnh thực tế và đặt mức giá chào của riêng bạn.</p>
            <span>Chưa có giá tham khảo? Không sao, chúng tôi sẽ ghi rõ điều đó.</span>
          </div>
          <div className="wizard-local-note">
            <FileText size={14} />
            Bản nháp chỉ lưu trong phiên này.
          </div>
        </aside>
        <div className="wizard-main">
          <div className="wizard-progress">
            <span>BƯỚC {step} / 5</span>
            <strong>{Math.round((step / 5) * 100)}%</strong>
            <div>
              <i style={{ width: `${step * 20}%` }} />
            </div>
          </div>
          <form className="panel wizard-form" onSubmit={next} noValidate>
            <div className="wizard-form-heading">
              <h2>{steps[step - 1]}</h2>
              <p>{descriptions[step - 1]}</p>
            </div>
            {step === 1 && (
              <>
                <div className="field">
                  <label>
                    Bạn muốn <span className="required">*</span>
                  </label>
                  <div className="trade-options">
                    {(
                      [
                        {
                          id: "sell",
                          name: "Cần bán",
                          description: "Tìm chủ mới, giá bạn đặt",
                          icon: Tag,
                        },
                        {
                          id: "trade",
                          name: "Trao đổi",
                          description: "Đổi lấy mảnh ghép khác",
                          icon: ArrowLeftRight,
                        },
                        {
                          id: "gift",
                          name: "Tặng lại",
                          description: "Chia sẻ với người cần",
                          icon: Gift,
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => update("trade", item.id as TradeType)}
                        className={`trade-option ${form.trade === item.id ? "selected" : ""}`}
                        aria-pressed={form.trade === item.id}
                      >
                        <item.icon size={24} strokeWidth={1.5} />
                        <strong>{item.name}</strong>
                        <small>{item.description}</small>
                        <span className="choice-circle">
                          {form.trade === item.id && <Check size={10} />}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>
                    Danh mục linh kiện <span className="required">*</span>
                  </label>
                  <div className="wizard-categories">
                    {categories.map((category) => (
                      <button
                        type="button"
                        key={category.id}
                        className={form.category === category.id ? "selected" : ""}
                        onClick={() => {
                          update("category", category.id);
                          update("catalog", "");
                        }}
                        aria-pressed={form.category === category.id}
                      >
                        <CategoryIcon category={category.id} size={27} />
                        <strong>{category.name}</strong>
                        <small>{category.subtitle}</small>
                        {form.category === category.id && (
                          <Check className="category-check" size={13} />
                        )}
                      </button>
                    ))}
                  </div>
                  {errors.category && (
                    <span role="alert" className="field-message">
                      {errors.category}
                    </span>
                  )}
                </div>
                <div className="notice">
                  <Info size={17} />
                  <span>
                    Đăng tin không đồng nghĩa với tạo đơn hàng. Hai bên tự trao đổi và thỏa thuận,
                    PCBuild không cung cấp thanh toán trực tuyến.
                  </span>
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <Field
                  label="Tiêu đề tin đăng"
                  required
                  error={errors.title}
                  htmlFor="listing-title"
                  hint="Một tiêu đề rõ model và điểm cần lưu ý sẽ dễ tìm hơn."
                >
                  <input
                    id="listing-title"
                    value={form.title}
                    maxLength={100}
                    onChange={(e) => update("title", e.target.value)}
                    placeholder="Ví dụ: AMD Ryzen 5 5600X — full box"
                  />
                </Field>
                <div className="field-row">
                  <Field
                    label="Model người bán khai báo"
                    required
                    error={errors.model}
                    htmlFor="listing-model"
                  >
                    <input
                      id="listing-model"
                      value={form.model}
                      maxLength={120}
                      onChange={(e) => update("model", e.target.value)}
                      placeholder="Nhập chính xác model"
                    />
                  </Field>
                  <Field label="Tình trạng khai báo" required htmlFor="listing-condition">
                    <select
                      id="listing-condition"
                      value={form.condition}
                      onChange={(e) => update("condition", e.target.value as "used" | "new")}
                    >
                      <option value="used">Đã qua sử dụng</option>
                      <option value="new">Chưa sử dụng</option>
                    </select>
                  </Field>
                </div>
                <Field
                  label="Mô tả chi tiết"
                  required
                  error={errors.description}
                  htmlFor="listing-description"
                  hint={`${form.description.length}/3000 ký tự · Ít nhất 20 ký tự.`}
                >
                  <textarea
                    id="listing-description"
                    rows={6}
                    value={form.description}
                    maxLength={3000}
                    onChange={(e) => update("description", e.target.value)}
                    placeholder="Tình trạng hoạt động, ngoại hình, phụ kiện đi kèm, lý do nhượng lại và cách bạn muốn trao đổi..."
                  />
                </Field>
                <div className="catalog-option">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={linkCatalog}
                      onChange={(e) => {
                        setLinkCatalog(e.target.checked);
                        if (!e.target.checked) update("catalog", "");
                      }}
                    />
                    <span>
                      Chủ động liên kết SKU catalog <span className="muted">(tùy chọn)</span>
                    </span>
                  </label>
                  <p>
                    Catalog chỉ là thông tin tham chiếu, không xác nhận tình trạng hoặc tương thích
                    linh kiện.
                  </p>
                  {linkCatalog && (
                    <select
                      className="form-input mt-4"
                      aria-label="Chọn SKU catalog"
                      value={form.catalog}
                      onChange={(e) => update("catalog", e.target.value)}
                    >
                      <option value="">Không chọn / chưa có SKU phù hợp</option>
                      {app.products.filter((product) => product.type.toLowerCase().includes(form.category)).map((product) => (
                        <option key={product.id} value={product.id}>{product.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <div className="field-row">
                  <Field
                    label="Giá chào (VND)"
                    required={form.trade === "sell"}
                    error={errors.price}
                    htmlFor="listing-price"
                    hint={
                      form.trade === "gift"
                        ? "Tin tặng lại không có giá chào."
                        : "Giá do bạn tự đặt, không phải giá thị trường."
                    }
                  >
                    <input
                      id="listing-price"
                      type="number"
                      min="0"
                      disabled={form.trade === "gift"}
                      value={form.trade === "gift" ? "0" : form.price}
                      onChange={(e) => update("price", e.target.value)}
                      placeholder={
                        form.trade === "trade" ? "Có thể để trống khi trao đổi" : "Ví dụ: 2450000"
                      }
                    />
                  </Field>
                  <Field label="Khu vực" required error={errors.area} htmlFor="listing-area">
                    <select
                      id="listing-area"
                      value={form.area}
                      onChange={(e) => update("area", e.target.value)}
                    >
                      <option value="">Chọn khu vực trao đổi</option>
                      {app.areas.map((area) => (
                        <option key={area.id} value={area.id}>{area.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="reference-price wizard-reference">
                  <span>Giá thị trường tham khảo</span>
                  <strong>Chưa có giá tham khảo</strong>
                </div>
                <div className="field">
                  <label>
                    Ảnh linh kiện <span className="required">*</span>
                    <span className="muted"> ({form.images.length}/6)</span>
                  </label>
                  <input
                    ref={fileRef}
                    className="sr-only"
                    type="file"
                    accept="image/*"
                    multiple
                    aria-label="Tải ảnh linh kiện lên"
                    onChange={(e) => void upload(e.target.files)}
                  />
                  <div
                    className={`image-upload-area ${errors.images ? "upload-error" : ""}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void upload(e.dataTransfer.files);
                    }}
                  >
                    <UploadCloud size={32} strokeWidth={1.4} />
                    <strong>Kéo thả ảnh linh kiện vào đây</strong>
                    <span>JPG, PNG, WebP · Tối đa 5 MB / ảnh · Tối đa 6 ảnh</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={uploading || form.images.length >= 6}
                      onClick={() => fileRef.current?.click()}
                    >
                      {uploading ? (
                        <Spinner label="Đang đọc ảnh..." />
                      ) : (
                        <>
                          <ImagePlus size={15} />
                          Chọn ảnh từ máy
                        </>
                      )}
                    </button>
                  </div>
                  {errors.images && (
                    <span role="alert" className="field-message">
                      {errors.images}
                    </span>
                  )}
                  {form.images.length > 0 && (
                    <div className="uploaded-images">
                      {form.images.map((image, index) => (
                        <div key={index}>
                          <img src={image} alt={`Ảnh linh kiện ${index + 1}`} />
                          {index === 0 && <span>Ảnh bìa</span>}
                          <button
                            type="button"
                            aria-label={`Xóa ảnh ${index + 1}`}
                            onClick={() => {
                              const imageId = form.imageIds?.[index];
                              if (imageId) void api(`marketplace/images/${encodeURIComponent(imageId)}`, { method: "DELETE" }).catch(() => {});
                              setForm((previous) => ({ ...previous, images: previous.images.filter((_, position) => position !== index), imageIds: (previous.imageIds || []).filter((_, position) => position !== index) }));
                            }}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <span className="field-hint">
                    Ảnh được lưu trên máy chủ PCBuild sau khi xác nhận đăng tin.
                  </span>
                </div>
              </>
            )}
            {step === 4 && (
              <>
                <div className="listing-preview">
                  <div className="preview-cover">
                    <img src={form.images[0]} alt={form.model} />
                    <span className="status-badge status-new">Bản xem trước</span>
                  </div>
                  <div className="preview-body">
                    <span className="topic-text">
                      {categories.find((category) => category.id === form.category)?.fullName}
                    </span>
                    <h3>{form.title}</h3>
                    <div className="preview-meta">
                      <MapPin size={13} />
                      {app.areas.find((area) => area.id === form.area)?.name || "Chưa chọn khu vực"}
                      <span>·</span>
                      {form.condition === "used" ? "Đã qua sử dụng" : "Chưa sử dụng"}
                    </div>
                    <div className="price-block">
                      <span className="price-label">Giá chào</span>
                      <strong>
                        {form.trade === "gift"
                          ? "Tặng lại"
                          : form.trade === "trade" && !form.price
                            ? "Thỏa thuận đổi"
                            : money(Number(form.price))}
                      </strong>
                    </div>
                    <div className="reference-price">
                      <span>Giá thị trường tham khảo</span>
                      <strong>Chưa có giá tham khảo</strong>
                    </div>
                    <p className="description-text">{form.description}</p>
                    <div className="preview-seller">
                      Người đăng: <strong>{app.user.name}</strong>
                      <span>
                        SKU catalog: {linkCatalog && form.catalog ? form.catalog : "Chưa chọn"}
                      </span>
                    </div>
                  </div>
                </div>
                <p className="field-hint mt-4">
                  Bạn có thể quay lại để chỉnh sửa. Tin chưa được hiển thị trên chợ.
                </p>
              </>
            )}
            {step === 5 && (
              <>
                <div className="confirmation-illustration">
                  <CircleCheck size={40} strokeWidth={1.3} />
                </div>
                <h3 className="confirmation-title">Sẵn sàng kết nối với chủ mới?</h3>
                <div className="confirmation-list">
                  <div>
                    <Check size={15} />
                    <span>{form.title}</span>
                  </div>
                  <div>
                    <Check size={15} />
                    <span>
                      {categories.find((category) => category.id === form.category)?.name} ·{" "}
                      {app.areas.find((area) => area.id === form.area)?.name || "Chưa chọn khu vực"}
                    </span>
                  </div>
                  <div>
                    <Check size={15} />
                    <span>
                      {form.images.length} ảnh linh kiện ·{" "}
                      {form.trade === "sell"
                        ? "Tin cần bán"
                        : form.trade === "trade"
                          ? "Tin trao đổi"
                          : "Tin tặng lại"}
                    </span>
                  </div>
                </div>
                <label className="checkbox-label confirm-checkbox">
                  <input
                    type="checkbox"
                    checked={accurate}
                    onChange={(e) => setAccurate(e.target.checked)}
                  />
                  <span>
                    Tôi xác nhận thông tin, tình trạng linh kiện và hình ảnh trong tin là nội dung
                    do tôi chủ động khai báo.
                  </span>
                </label>
                <label className="checkbox-label confirm-checkbox">
                  <input
                    type="checkbox"
                    checked={understood}
                    onChange={(e) => setUnderstood(e.target.checked)}
                  />
                  <span>
                    Tôi hiểu tin đăng không tạo đơn hàng, thanh toán, bảo hành hay xác nhận tương thích.
                  </span>
                </label>
                {errors.confirmation && (
                  <p className="field-message mt-3" role="alert">
                    {errors.confirmation}
                  </p>
                )}
                <div className="notice mt-6">
                  <Info size={17} />
                  <span>
                    Chỉ tin được bạn xác nhận mới xuất hiện trong chợ. Build riêng của bạn không tự
                    động chuyển thành tin đăng.
                  </span>
                </div>
              </>
            )}
            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={step === 1 || publishing}
                onClick={() => {
                  setStep(step - 1);
                  setErrors({});
                }}
              >
                <ArrowLeft size={15} />
                Quay lại
              </button>
              <span>{step} / 5</span>
              <button type="submit" className="btn btn-primary" disabled={publishing || uploading}>
                {publishing ? (
                  <Spinner label="Đang lưu tin đăng..." />
                ) : step === 5 ? (
                  <>
                    Xác nhận đăng tin
                    <Check size={16} />
                  </>
                ) : (
                  <>
                    Tiếp tục
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
