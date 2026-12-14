import {
  Bookmark,
  CircuitBoard,
  Cpu,
  Fan,
  HardDrive,
  Keyboard,
  MapPin,
  MemoryStick,
  Microchip,
  Zap,
} from "lucide-react";
import { categories, money } from "../data";
import { useApp } from "../context";
import type { CategoryId, Listing } from "../types";

export const categoryIcons = {
  gpu: Microchip,
  cpu: Cpu,
  ram: MemoryStick,
  mainboard: CircuitBoard,
  ssd: HardDrive,
  psu: Zap,
  case: Fan,
  gear: Keyboard,
};
export function CategoryIcon({ category, size = 25 }: { category: CategoryId; size?: number }) {
  const Icon = categoryIcons[category];
  return <Icon size={size} strokeWidth={1.5} />;
}

export function Price({ listing, large = false }: { listing: Listing; large?: boolean }) {
  return (
    <div className={`price-block ${large ? "price-large" : ""}`}>
      <span className="price-label">Giá chào</span>
      <strong>
        {listing.trade === "gift"
          ? "Tặng lại"
          : listing.trade === "trade" && !listing.price
            ? "Thỏa thuận đổi"
            : money(listing.price)}
      </strong>
    </div>
  );
}

export function ListingCard({ listing, compact = false }: { listing: Listing; compact?: boolean }) {
  const { saved, toggleSaved } = useApp();
  const isSaved = saved.includes(listing.id);
  const shortArea = listing.area === "TP. Hồ Chí Minh" ? "TP. Hồ Chí Minh" : listing.area;
  return (
    <article
      className={`listing-card ${compact ? "listing-card-compact" : ""} ${listing.status !== "open" ? "listing-unavailable" : ""}`}
    >
      <div className="listing-image-wrap">
        <a href={`#/tin/${listing.id}`} aria-label={`Xem ${listing.title}`}>
          <img className="listing-image" src={listing.image} alt={listing.model} loading="lazy" />
        </a>
        <span className={`listing-badge ${listing.trade !== "sell" ? "badge-mint" : ""}`}>
          {listing.status === "closed"
            ? "Đã đóng tin"
            : listing.status === "hidden"
              ? "Đã ẩn"
              : listing.trade === "gift"
                ? "Tặng cộng đồng"
                : listing.trade === "trade"
                  ? "Trao đổi"
                  : listing.condition === "new"
                    ? "Chưa sử dụng"
                    : "Đã qua sử dụng"}
        </span>
        <button
          className={`save-button ${isSaved ? "is-saved" : ""}`}
          onClick={() => toggleSaved(listing.id)}
          aria-label={isSaved ? `Bỏ lưu ${listing.title}` : `Lưu ${listing.title}`}
          aria-pressed={isSaved}
        >
          <Bookmark size={16} fill={isSaved ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="listing-body">
        <span className="listing-category">
          {categories.find((category) => category.id === listing.category)?.name}
        </span>
        <a className="listing-title" href={`#/tin/${listing.id}`}>
          {listing.title}
        </a>
        <Price listing={listing} />
        <div className="listing-meta">
          <span>
            <MapPin size={12} />
            {shortArea}
          </span>
          <span>{listing.time}</span>
        </div>
      </div>
    </article>
  );
}
