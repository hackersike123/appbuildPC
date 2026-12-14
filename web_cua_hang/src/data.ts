import type { CategoryId, OfferStatus } from "./types";

export const money = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(amount)} ₫`;

export const categories: { id: CategoryId; name: string; fullName: string; subtitle: string }[] = [
  { id: "gpu", name: "Card đồ họa", fullName: "Card đồ họa (VGA)", subtitle: "GPU / VGA" },
  { id: "cpu", name: "CPU", fullName: "Bộ vi xử lý (CPU)", subtitle: "Bộ vi xử lý" },
  { id: "ram", name: "RAM", fullName: "Bộ nhớ RAM", subtitle: "Bộ nhớ trong" },
  { id: "mainboard", name: "Mainboard", fullName: "Bo mạch chủ", subtitle: "Bo mạch chủ" },
  { id: "ssd", name: "SSD / HDD", fullName: "Ổ cứng SSD / HDD", subtitle: "Lưu trữ" },
  { id: "psu", name: "Nguồn máy tính", fullName: "Nguồn máy tính (PSU)", subtitle: "PSU" },
  { id: "case", name: "Case & tản nhiệt", fullName: "Case & tản nhiệt", subtitle: "Vỏ máy / Cooling" },
  { id: "gear", name: "Gaming gear", fullName: "Thiết bị ngoại vi", subtitle: "Thiết bị ngoại vi" },
];

export const offerLabels: Record<OfferStatus, string> = {
  new: "Mới",
  exchanging: "Đang trao đổi",
  accepted: "Đã chấp nhận",
  rejected: "Đã từ chối",
  closed: "Đã đóng",
};
