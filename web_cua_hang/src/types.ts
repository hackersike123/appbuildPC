export type CategoryId = "gpu" | "cpu" | "ram" | "mainboard" | "ssd" | "psu" | "case" | "gear";
export type ListingStatus = "open" | "closed" | "hidden";
export type TradeType = "sell" | "trade" | "gift";
export type OfferStatus = "new" | "exchanging" | "accepted" | "rejected" | "closed";

export interface Seller {
  id?: string;
  name: string;
  role?: string;
  initials: string;
  color: string;
  area: string;
  bio?: string;
  notifications?: boolean;
}

export interface Listing {
  id: string;
  title: string;
  model: string;
  category: CategoryId;
  condition: "used" | "new";
  trade: TradeType;
  price: number;
  area: string;
  image: string;
  images: string[];
  description: string;
  seller: Seller;
  time: string;
  status: ListingStatus;
  catalog?: string;
  moderationPreviousStatus?: "open" | "closed";
}

export interface Message {
  id: string;
  text: string;
  own: boolean;
  time: string;
  system?: boolean;
}

export interface Offer {
  id: string;
  listingId: string;
  person: Seller;
  amount: number | null;
  direction: "sent" | "received";
  status: OfferStatus;
  messages: Message[];
}

export interface Comment {
  id: string;
  author: string;
  initials: string;
  text: string;
  time: string;
}

export interface Post {
  hidden?: boolean;
  id: string;
  title: string;
  topic: string;
  author: Seller;
  time: string;
  body: string;
  image?: string;
  comments: Comment[];
  likes: number;
  commentCount?: number;
}

export interface Report {
  id: string;
  targetId: string;
  targetType: "listing" | "post";
  title: string;
  reason: string;
  detail: string;
  status: "pending" | "resolved";
  time: string;
  resolution?: string;
  action?: "hide" | "restore" | "dismiss";
  history?: { action: string; reason: string; time: string }[];
}

export interface ListingDraft {
  trade: TradeType;
  category: CategoryId | "";
  title: string;
  model: string;
  condition: "used" | "new";
  description: string;
  price: string;
  area: string;
  images: string[];
  imageIds?: string[];
  catalog: string;
  step: number;
}
