import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronRight,
  HeartHandshake,
  MapPin,
  MessageCircle,
  MessageSquare,
  MoveUpRight,
  Sparkles,
  Users,
} from "lucide-react";
import { categories } from "../data";
import { navigate, useApp } from "../context";
import { CategoryIcon, ListingCard } from "../components/ListingCard";
import { Avatar, TextLink } from "../components/ui";

export default function Home() {
  const app = useApp();
  const [location, setLocation] = useState("Tất cả");
  const selectedArea = location === "Tất cả" ? app.region : location;
  const latest = app.listings
    .filter(
      (listing) =>
        listing.status === "open" &&
        (selectedArea === "Tất cả" ||
          selectedArea === "Toàn quốc" ||
          listing.area === selectedArea),
    )
    .slice(0, 5);
  const localListings = app.listings
    .filter(
      (listing) =>
        listing.status === "open" &&
        listing.area === (app.region === "Toàn quốc" ? "TP. Hồ Chí Minh" : app.region),
    )
    .slice(0, 3);
  return (
    <div className="container home-page">
      <section className="hero">
        <img
          className="hero-art"
          src="/images/hero-pc.webp"
          alt="Góc PC đen với ánh sáng mint, do cộng đồng chia sẻ"
          fetchPriority="high"
        />
        <div className="hero-content">
          <div className="eyebrow">
            <span className="eyebrow-line" />
            KHÔNG CHỈ LÀ LINH KIỆN
          </div>
          <h1>
            Build chất riêng.
            <br />
            <span>Kết nối đam mê.</span>
          </h1>
          <p>
            Nơi mua bán, trao đổi linh kiện và gặp gỡ
            <br className="desktop-break" /> những người cùng chung một đam mê PC.
          </p>
          <div className="hero-actions">
            <a href="#/cho-pc" className="btn btn-primary">
              Khám phá Chợ PC
              <ArrowRight size={17} />
            </a>
            <a href="#/tai-khoan?tab=builds" className="btn btn-glass">
              <Box size={17} />
              Chia sẻ cấu hình
            </a>
          </div>
          <div className="hero-footnote">
            <Users size={14} />
            <span>Từ cộng đồng. Dành cho cộng đồng.</span>
          </div>
        </div>
        <div className="hero-top-label">
          <span className="live-dot" />
          GÓC BUILD CỘNG ĐỒNG
        </div>
        <a className="hero-build-label" href="#/tai-khoan?tab=builds">
          <div>
            <span>BUILD CỦA BẠN</span>
            <strong>
              Cấu hình PC<span>Tạo liên kết snapshot</span>
            </strong>
          </div>
          <span className="hero-build-arrow">
            <ArrowUpRight size={21} />
          </span>
        </a>
        <div className="hero-pagination">
          <i />
          <i />
          <i />
        </div>
      </section>

      <section className="category-section">
        <div className="section-heading small-heading">
          <h2>Bắt đầu từ linh kiện bạn cần</h2>
          <TextLink href="#/cho-pc">Tất cả danh mục</TextLink>
        </div>
        <div className="category-grid">
          {categories.map((category) => (
            <a
              className="category-tile"
              key={category.id}
              href={`#/cho-pc?category=${category.id}`}
            >
              <CategoryIcon category={category.id} />
              <span>{category.name}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="latest-section">
        <div className="section-heading">
          <div className="section-title">
            <span className="section-marker" />
            <h2>Tin mới lên sóng</h2>
          </div>
          <div className="section-heading-right">
            <div className="region-tabs" aria-label="Lọc khu vực tin mới">
              {["Tất cả", "TP. Hồ Chí Minh", "Hà Nội"].map((area) => (
                <button
                  key={area}
                  onClick={() => setLocation(area)}
                  className={location === area ? "active" : ""}
                >
                  {area}
                </button>
              ))}
            </div>
            <TextLink href="#/cho-pc">Xem tất cả</TextLink>
          </div>
        </div>
        {latest.length ? (
          <div className="product-grid home-products">
            {latest.map((listing) => (
              <ListingCard listing={listing} key={listing.id} />
            ))}
          </div>
        ) : (
          <div className="inline-empty">
            Chưa có tin trong khu vực này.{" "}
            <button
              onClick={() => {
                app.setRegion("Toàn quốc");
                setLocation("Tất cả");
              }}
            >
              Khám phá toàn quốc
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </section>

      <section className="values-strip">
        <div>
          <span className="value-icon">
            <HeartHandshake size={23} strokeWidth={1.5} />
          </span>
          <span>
            <strong>Kết nối trực tiếp</strong>
            <small>Trao đổi rõ ràng, chủ động thỏa thuận.</small>
          </span>
        </div>
        <div>
          <span className="value-icon">
            <MessageSquare size={23} strokeWidth={1.5} />
          </span>
          <span>
            <strong>Giá chào, bạn quyết định</strong>
            <small>Gửi đề nghị phù hợp với nhu cầu của bạn.</small>
          </span>
        </div>
        <div>
          <span className="value-icon">
            <Sparkles size={23} strokeWidth={1.5} />
          </span>
          <span>
            <strong>Vòng đời mới cho linh kiện</strong>
            <small>Đồ bạn không dùng, build người khác cần.</small>
          </span>
        </div>
      </section>

      <section className="region-section">
        <div className="section-heading">
          <div className="section-title">
            <MapPin size={21} className="mint" />
            <h2>Gần bạn, dễ kết nối</h2>
            <span className="location-tag">
              {app.region === "Toàn quốc" ? "TP. Hồ Chí Minh" : app.region}
            </span>
          </div>
          <TextLink
            href={`#/cho-pc?area=${encodeURIComponent(app.region === "Toàn quốc" ? "TP. Hồ Chí Minh" : app.region)}`}
          >
            Khám phá khu vực
          </TextLink>
        </div>
        <div className="local-grid">
          {localListings.map((listing) => (
            <ListingCard listing={listing} key={listing.id} compact />
          ))}
        </div>
        {!localListings.length && (
          <div className="inline-empty">
            Chưa có tin đăng tại khu vực này.{" "}
            <a href="#/cho-pc">
              Xem chợ toàn quốc
              <ArrowRight size={14} />
            </a>
          </div>
        )}
      </section>

      <section className="community-home-section">
        <div className="section-heading">
          <div className="section-title">
            <span className="section-marker violet" />
            <h2>Cùng build, cùng chia sẻ</h2>
          </div>
          <TextLink href="#/cong-dong">Đến cộng đồng</TextLink>
        </div>
        <div className="community-home-grid">
          {app.posts
            .filter((post) => !post.hidden)
            .slice(0, 3)
            .map((post, index) => (
              <article className="community-preview" key={post.id}>
                <a
                  className={`community-preview-image editorial-${index}`}
                  href={`#/bai-viet/${post.id}`}
                >
                  {post.image ? (
                    <img src={post.image} alt="Góc setup PC của cộng đồng" loading="lazy" />
                  ) : (
                    <div>
                      <CategoryIcon category={index === 1 ? "gpu" : "cpu"} size={56} />
                      <span>{index === 1 ? "CHỌN ĐÚNG LINH KIỆN" : "BUILD TỪ NHU CẦU"}</span>
                    </div>
                  )}
                  <span className="topic-badge">{post.topic}</span>
                  <ArrowUpRight size={18} className="editorial-arrow" />
                </a>
                <div className="community-preview-body">
                  <a href={`#/bai-viet/${post.id}`}>
                    <h3>{post.title}</h3>
                  </a>
                  <div className="post-preview-meta">
                    <span>
                      <Avatar person={post.author} size="small" />
                      {post.author.name}
                    </span>
                    <span>
                      <MessageCircle size={13} />
                      {post.commentCount ?? post.comments.length}
                    </span>
                  </div>
                </div>
              </article>
            ))}
        </div>
      </section>

      <section className="home-cta">
        <div className="cta-wireframe">
          <Box size={62} strokeWidth={1} />
          <span />
          <span />
        </div>
        <div>
          <div className="eyebrow">MỖI LINH KIỆN, MỘT CƠ HỘI MỚI</div>
          <h2>
            Linh kiện đang nằm yên?
            <br />
            Để nó tiếp tục một hành trình.
          </h2>
          <p>Đăng tin bán, trao đổi hoặc tặng lại cho người cần.</p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            if (app.requireAuth()) navigate("/dang-tin");
          }}
        >
          Đăng tin đầu tiên
          <MoveUpRight size={17} />
        </button>
      </section>
      <div className="home-bottom-note">
        <Check size={13} />
        Thông tin do thành viên tự khai báo. Hãy kiểm tra linh kiện và trao đổi kỹ trước khi quyết
        định.
        <ChevronRight size={13} />
      </div>
    </div>
  );
}
