import { useEffect, useState } from "react";
import { ArrowRight, Box, CircleAlert, Info, LockKeyhole } from "lucide-react";
import { api } from "../api";
import { money } from "../data";
import { EmptyState, Spinner } from "../components/ui";

interface SnapshotProduct { id: string; type: string; name: string; price?: number; priceSource?: string }
interface BuildSnapshot {
  id: string;
  name: string;
  budget: number;
  components: Record<string, SnapshotProduct | null>;
  totalPrice: number;
  sharedBy: string;
  sharedAt: string;
  disclaimer: string;
}

const categoryNames: Record<string, string> = { CPU: "CPU", MAINBOARD: "Mainboard", GPU: "Card đồ họa", RAM: "RAM", SSD: "Ổ lưu trữ", PSU: "Nguồn", CASE: "Vỏ máy", "TẢN NHIỆT": "Tản nhiệt" };

export default function SharedBuild({ token }: { token: string }) {
  const [snapshot, setSnapshot] = useState<BuildSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true); setMissing(false);
    void api<BuildSnapshot>(`shared-builds/${encodeURIComponent(token)}`)
      .then((data) => { if (active) setSnapshot(data); })
      .catch(() => { if (active) setMissing(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  if (loading) return <div className="container page-shell route-loading"><Spinner label="Đang tải snapshot cấu hình…" /></div>;
  if (missing || !snapshot) return <div className="container page-shell"><EmptyState icon={<CircleAlert size={28} />} title="Liên kết snapshot không còn hiệu lực" description="Chủ cấu hình có thể đã thu hồi liên kết hoặc liên kết đã hết hạn." action={<a className="btn btn-primary" href="#/">Về PCBuild<ArrowRight size={16} /></a>} /></div>;
  const parts = Object.entries(snapshot.components || {}).filter((entry): entry is [string, SnapshotProduct] => Boolean(entry[1]));
  return <div className="container page-shell shared-build-page">
    <section className="panel panel-padding">
      <div className="eyebrow">SNAPSHOT CẤU HÌNH PC</div>
      <h1>{snapshot.name}</h1>
      <p>Được chia sẻ bởi <strong>{snapshot.sharedBy}</strong> · {new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(new Date(snapshot.sharedAt))}</p>
      <div className="build-info-tags"><span><Box size={14} />{parts.length} linh kiện</span><span><LockKeyhole size={14} />Chỉ xem</span></div>
    </section>
    <section className="panel panel-padding mt-6">
      <h2>Linh kiện trong cấu hình</h2>
      <div className="table-scroll"><table className="components-table"><thead><tr><th>Hạng mục</th><th>Linh kiện</th><th>Giá tham khảo lúc chia sẻ</th></tr></thead>
        <tbody>{parts.map(([type, item]) => <tr key={type}><td>{categoryNames[type] || type}</td><td><strong>{item.name}</strong></td><td>{item.price && item.price > 0 ? money(Number(item.price)) : "Chưa có giá"}</td></tr>)}</tbody>
      </table></div>
      <div className="build-components-footer"><Info size={15} /><span>{snapshot.disclaimer}</span></div>
      <div className="account-section-heading mt-5"><strong>Tổng giá tham khảo: {money(Number(snapshot.totalPrice || 0))}</strong><span>Ngân sách chủ build: {money(Number(snapshot.budget || 0))}</span></div>
    </section>
    <div className="build-bottom-cta"><div><Box size={26} /><span><strong>Build của bạn, câu chuyện của bạn.</strong><small>Khám phá linh kiện và cộng đồng PCBuild.</small></span></div><a href="#/cho-pc" className="btn btn-secondary">Tìm linh kiện<ArrowRight size={15} /></a></div>
  </div>;
}
