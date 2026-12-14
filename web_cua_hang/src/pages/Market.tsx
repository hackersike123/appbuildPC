import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowRight,
  Check,
  ChevronRight,
  Grid2X2,
  List,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import { categories, money } from "../data";
import { useApp } from "../context";
import { CategoryIcon, ListingCard } from "../components/ListingCard";
import { Breadcrumb, EmptyState, PageHeading, TextLink } from "../components/ui";

export default function Market({ params }: { params: URLSearchParams }) {
  const app = useApp();
  const paramString = params.toString();
  const [query, setQuery] = useState(params.get("q") || "");
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    params.get("category") ? [params.get("category")!] : [],
  );
  const [area, setArea] = useState(params.get("area") || app.region);
  const [trade, setTrade] = useState("all");
  const [condition, setCondition] = useState("all");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("latest");
  const [layout, setLayout] = useState("grid");
  const [includeClosed, setIncludeClosed] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  useEffect(() => {
    const next = new URLSearchParams(paramString);
    setQuery(next.get("q") || "");
    setSelectedCategories(next.get("category") ? [next.get("category")!] : []);
    setArea(next.get("area") || app.region);
  }, [paramString, app.region]);
  const reset = () => {
    setQuery("");
    setSelectedCategories([]);
    setArea("Toàn quốc");
    setTrade("all");
    setCondition("all");
    setMinPrice("");
    setMaxPrice("");
    setIncludeClosed(false);
  };
  const toggleCategory = (id: string) =>
    setSelectedCategories((previous) =>
      previous.includes(id) ? previous.filter((category) => category !== id) : [...previous, id],
    );
  const priceInvalid =
    (minPrice !== "" && Number(minPrice) < 0) ||
    (maxPrice !== "" && Number(maxPrice) < 0) ||
    (!!minPrice && !!maxPrice && Number(minPrice) > Number(maxPrice));
  const results = useMemo(
    () =>
      app.listings
        .filter(
          (listing) =>
            listing.status !== "hidden" &&
            (includeClosed || listing.status === "open") &&
            (!query ||
              `${listing.title} ${listing.model} ${listing.description}`
                .toLocaleLowerCase("vi")
                .includes(query.toLocaleLowerCase("vi"))) &&
            (!selectedCategories.length || selectedCategories.includes(listing.category)) &&
            (area === "Toàn quốc" || listing.area === area) &&
            (trade === "all" || listing.trade === trade) &&
            (condition === "all" || listing.condition === condition) &&
            (!minPrice || listing.price >= Number(minPrice)) &&
            (!maxPrice || listing.price <= Number(maxPrice)) &&
            !priceInvalid,
        )
        .sort((a, b) =>
          sort === "price-asc" ? a.price - b.price : sort === "price-desc" ? b.price - a.price : 0,
        ),
    [
      app.listings,
      query,
      selectedCategories,
      area,
      trade,
      condition,
      minPrice,
      maxPrice,
      sort,
      includeClosed,
      priceInvalid,
    ],
  );
  const relatedPosts = query.trim()
    ? app.posts.filter(
        (post) =>
          !post.hidden &&
          `${post.title} ${post.body}`
            .toLocaleLowerCase("vi")
            .includes(query.toLocaleLowerCase("vi")),
      )
    : [];
  const activeFilterCount =
    selectedCategories.length +
    (area !== "Toàn quốc" ? 1 : 0) +
    (trade !== "all" ? 1 : 0) +
    (condition !== "all" ? 1 : 0) +
    (minPrice || maxPrice ? 1 : 0);
  return (
    <div className="container page-shell market-page">
      <Breadcrumb items={[{ label: "Chợ PC" }]} />
      <PageHeading
        eyebrow="LINH KIỆN TÌM CHỦ MỚI"
        title="Chợ linh kiện PC"
        description="Tìm mảnh ghép tiếp theo cho cấu hình của bạn."
      >
        <span className="market-heading-note">
          <span className="live-dot" />
          Mua bán · Trao đổi · Tặng lại
        </span>
      </PageHeading>
      <div className="market-search">
        <Search size={20} />
        <input
          aria-label="Tìm trong chợ linh kiện"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Bạn đang tìm linh kiện gì? Thử “RTX 3070”, “Ryzen 5”..."
        />
        {query && (
          <button className="icon-button" onClick={() => setQuery("")} aria-label="Xóa tìm kiếm">
            <X size={17} />
          </button>
        )}
        <span className="market-search-shortcut">Tìm trong chợ & cộng đồng</span>
      </div>
      <div className="market-layout">
        {filterOpen && (
          <button
            className="filter-backdrop"
            aria-label="Đóng bộ lọc"
            onClick={() => setFilterOpen(false)}
          />
        )}
        <aside
          className={`market-filters ${filterOpen ? "filters-open" : ""}`}
          aria-label="Bộ lọc linh kiện"
        >
          <div className="filter-title">
            <span>
              <SlidersHorizontal size={17} />
              Bộ lọc
            </span>
            <button onClick={reset} aria-label="Đặt lại bộ lọc">
              <RotateCcw size={13} />
              Đặt lại
            </button>
            <button
              className="filter-close icon-button"
              aria-label="Đóng bộ lọc"
              onClick={() => setFilterOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="filter-group">
            <h3>Danh mục linh kiện</h3>
            <div className="filter-options">
              {categories.map((category) => (
                <label
                  key={category.id}
                  className={`filter-option ${selectedCategories.includes(category.id) ? "selected" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes(category.id)}
                    onChange={() => toggleCategory(category.id)}
                  />
                  <span className="custom-checkbox">
                    {selectedCategories.includes(category.id) && <Check size={10} />}
                  </span>
                  <CategoryIcon category={category.id} size={15} />
                  <span>{category.name}</span>
                  <small>
                    {
                      app.listings.filter(
                        (listing) => listing.category === category.id && listing.status === "open",
                      ).length
                    }
                  </small>
                </label>
              ))}
            </div>
          </div>
          <div className="filter-group">
            <h3>Loại tin đăng</h3>
            <div className="filter-options">
              {[
                ["all", "Tất cả loại tin"],
                ["sell", "Cần bán"],
                ["trade", "Trao đổi"],
                ["gift", "Tặng lại"],
              ].map(([value, label]) => (
                <label className="filter-radio" key={value}>
                  <input
                    type="radio"
                    name="trade-filter"
                    value={value}
                    checked={trade === value}
                    onChange={() => setTrade(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="filter-group">
            <h3>Khoảng giá chào</h3>
            <div className="filter-price-inputs">
              <input
                aria-label="Giá chào tối thiểu"
                type="number"
                min="0"
                placeholder="Từ"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
              />
              <span>–</span>
              <input
                aria-label="Giá chào tối đa"
                type="number"
                min="0"
                placeholder="Đến"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              />
            </div>
            <span className="field-hint">Đơn vị: VND</span>
            {priceInvalid && (
              <p className="field-message" role="alert">
                Khoảng giá không hợp lệ. Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.
              </p>
            )}
            <div className="quick-prices">
              <button
                onClick={() => {
                  setMinPrice("");
                  setMaxPrice("2000000");
                }}
              >
                Dưới 2 triệu
              </button>
              <button
                onClick={() => {
                  setMinPrice("2000000");
                  setMaxPrice("5000000");
                }}
              >
                2 – 5 triệu
              </button>
            </div>
          </div>
          <div className="filter-group">
            <h3>Khu vực</h3>
            <select
              className="filter-select"
              aria-label="Lọc khu vực"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            >
              <option>Toàn quốc</option>
              {app.areas.map((location) => (
                <option key={location.id} value={location.name}>{location.name}</option>
              ))}
            </select>
          </div>
          <div className="filter-group">
            <h3>Tình trạng khai báo</h3>
            {[
              ["all", "Tất cả tình trạng"],
              ["used", "Đã qua sử dụng"],
              ["new", "Chưa sử dụng"],
            ].map(([value, label]) => (
              <label className="filter-radio" key={value}>
                <input
                  type="radio"
                  name="condition"
                  checked={condition === value}
                  onChange={() => setCondition(value)}
                />
                {label}
              </label>
            ))}
          </div>
          <label className="checkbox-label include-closed">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
            />
            Bao gồm tin đã đóng của tôi
          </label>
          <button className="btn btn-primary filter-apply" onClick={() => setFilterOpen(false)}>
            Xem {results.length} kết quả
            <ArrowRight size={16} />
          </button>
        </aside>
        <section className="market-results" aria-label="Kết quả tìm kiếm">
          <div className="results-toolbar">
            <div className="results-count">
              <strong>{app.marketState === "normal" ? results.length : "—"}</strong> tin đăng
              {query && <span> cho “{query}”</span>}
            </div>
            <div className="results-controls">
              <button
                className="btn btn-secondary mobile-filter-button"
                onClick={() => setFilterOpen(true)}
              >
                <SlidersHorizontal size={15} />
                Bộ lọc{activeFilterCount > 0 && <small>{activeFilterCount}</small>}
              </button>
              <label className="sort-select">
                <ArrowDownWideNarrow size={15} />
                <select
                  aria-label="Sắp xếp kết quả"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="latest">Mới nhất</option>
                  <option value="price-asc">Giá chào: thấp đến cao</option>
                  <option value="price-desc">Giá chào: cao đến thấp</option>
                </select>
              </label>
              <div className="view-switch">
                <button
                  aria-label="Hiển thị dạng lưới"
                  aria-pressed={layout === "grid"}
                  className={layout === "grid" ? "active" : ""}
                  onClick={() => setLayout("grid")}
                >
                  <Grid2X2 size={16} />
                </button>
                <button
                  aria-label="Hiển thị dạng danh sách"
                  aria-pressed={layout === "list"}
                  className={layout === "list" ? "active" : ""}
                  onClick={() => setLayout("list")}
                >
                  <List size={17} />
                </button>
              </div>
            </div>
          </div>
          {(activeFilterCount > 0 || query) && (
            <div className="active-filters">
              {query && (
                <button onClick={() => setQuery("")}>
                  “{query}”<X size={11} />
                </button>
              )}
              {selectedCategories.map((id) => (
                <button key={id} onClick={() => toggleCategory(id)}>
                  {categories.find((category) => category.id === id)?.name}
                  <X size={11} />
                </button>
              ))}
              {area !== "Toàn quốc" && (
                <button onClick={() => setArea("Toàn quốc")}>
                  {area}
                  <X size={11} />
                </button>
              )}
              {(minPrice || maxPrice) && (
                <button
                  onClick={() => {
                    setMinPrice("");
                    setMaxPrice("");
                  }}
                >
                  {minPrice ? money(Number(minPrice)) : "0 ₫"} –{" "}
                  {maxPrice ? money(Number(maxPrice)) : "Không giới hạn"}
                  <X size={11} />
                </button>
              )}
              <button className="clear-filters" onClick={reset}>
                Xóa tất cả
              </button>
            </div>
          )}
          {app.marketState === "error" ? (
            <div className="panel">
              <EmptyState
                icon={<WifiOff size={28} />}
                title="Kết nối đang bị gián đoạn"
                description="Chưa thể tải tin đăng từ máy chủ PCBuild."
                action={
                  <button className="btn btn-primary" onClick={() => window.location.reload()}>
                    <RotateCcw size={16} />
                    Thử lại
                  </button>
                }
              />
            </div>
          ) : app.marketState === "loading" ? (
            <>
              <div className="notice">
                <span className="live-dot mt-2" />
                Đang tải tin đăng từ máy chủ PCBuild…
              </div>
              <div className="product-grid" aria-busy="true" aria-label="Đang tải tin">
                {Array.from({ length: 8 }, (_, index) => (
                  <div className="skeleton-card" key={index}>
                    <div className="skeleton" />
                    <span className="skeleton" />
                    <span className="skeleton" />
                    <span className="skeleton" />
                  </div>
                ))}
              </div>
            </>
          ) : results.length ? (
            <>
              <div
                className={`product-grid market-product-grid ${layout === "list" ? "product-list" : ""}`}
              >
                {results.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
            </>
          ) : (
            <div className="panel">
              <EmptyState
                icon={<SearchX size={28} />}
                title="Chưa tìm thấy mảnh ghép phù hợp"
                description="Thử từ khóa khác, mở rộng khu vực hoặc bỏ bớt bộ lọc. Một linh kiện phù hợp có thể đang chờ bạn."
                action={
                  <button className="btn btn-primary" onClick={reset}>
                    <RotateCcw size={16} />
                    Xóa bộ lọc, khám phá lại
                  </button>
                }
              />
            </div>
          )}
          {relatedPosts.length > 0 && (
            <div className="related-search-posts">
              <div className="section-heading">
                <h2>Bài viết liên quan</h2>
                <TextLink href="#/cong-dong">Đến cộng đồng</TextLink>
              </div>
              {relatedPosts.map((post) => (
                <a key={post.id} href={`#/bai-viet/${post.id}`}>
                  <span className="topic-text">{post.topic}</span>
                  <strong>{post.title}</strong>
                  <ArrowRight size={17} />
                </a>
              ))}
            </div>
          )}
          {app.hasMoreListings && (
            <div className="results-bottom">
              <span>Đang hiển thị {results.length} tin phù hợp trong số tin đã tải.</span>
              <button className="btn btn-secondary" disabled={app.loadingMoreListings} onClick={() => void app.loadMoreListings().catch((error) => app.notify(error instanceof Error ? error.message : "Không tải thêm được tin đăng.", true))}>
                {app.loadingMoreListings ? "Đang tải…" : "Tải thêm tin"}
                <ChevronRight size={16} />
              </button>
            </div>
          )}
          <p className="results-disclaimer">
            Giá trên tin là <strong>giá chào do người bán khai báo</strong>, không phải giá thị
            trường tham khảo. Hãy xác nhận tình trạng, giá và phương thức giao dịch trực tiếp với người đăng.
          </p>
        </section>
      </div>
    </div>
  );
}
