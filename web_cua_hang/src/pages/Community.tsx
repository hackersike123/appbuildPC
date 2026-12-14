import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CircleAlert,
  Clock,
  Eye,
  Flag,
  Info,
  LogIn,
  MessageCircle,
  MessageSquare,
  PenLine,
  Plus,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { navigate, useApp } from "../context";
import { api, body } from "../api";
import {
  Avatar,
  BackLink,
  Breadcrumb,
  EmptyState,
  Field,
  PageHeading,
  TextLink,
} from "../components/ui";
import type { Post } from "../types";

export const topics = ["Tất cả", "Góc setup", "Hỏi đáp", "Kinh nghiệm", "Review"];

function CommunityGuidelines() {
  return (
    <div className="panel community-guidelines">
      <div className="sidebar-icon">
        <Users size={22} strokeWidth={1.5} />
      </div>
      <h3>
        Đam mê là điểm chung.
        <br />
        Tôn trọng là nguyên tắc.
      </h3>
      <p>Một góc nhỏ để hỏi, chia sẻ và cùng nhau build tốt hơn.</p>
      <ul>
        <li>
          <Check size={13} />
          Chia sẻ trải nghiệm thực tế.
        </li>
        <li>
          <Check size={13} />
          Góp ý có tinh thần xây dựng.
        </li>
        <li>
          <Check size={13} />
          Không spam hay công khai dữ liệu riêng.
        </li>
      </ul>
    </div>
  );
}

export default function Community({ params }: { params: URLSearchParams }) {
  const app = useApp();
  const topicParam = params.get("topic") || "Tất cả";
  const [topic, setTopic] = useState(topicParam);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("latest");
  useEffect(() => {
    setTopic(topicParam);
  }, [topicParam]);
  const posts = app.posts
    .filter(
      (post) =>
        !post.hidden &&
        (topic === "Tất cả" || post.topic === topic) &&
        `${post.title} ${post.body}`
          .toLocaleLowerCase("vi")
          .includes(query.toLocaleLowerCase("vi")),
    )
    .sort((a, b) => (sort === "comments" ? (b.commentCount ?? b.comments.length) - (a.commentCount ?? a.comments.length) : 0));
  return (
    <div className="container page-shell community-page">
      <Breadcrumb items={[{ label: "Cộng đồng" }]} />
      <section className="community-intro">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" />
            GÓC CỦA NGƯỜI MÊ PC
          </div>
          <h1>
            Một đam mê.<span> Nhiều góc nhìn.</span>
          </h1>
          <p>
            Hỏi điều bạn chưa biết. Chia sẻ điều bạn đã thử.
            <br />
            Cùng nhau tạo nên những cấu hình và kết nối tốt hơn.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => {
              if (app.requireAuth()) navigate("/tao-bai");
            }}
          >
            <PenLine size={16} />
            Viết bài chia sẻ
            <ArrowRight size={16} />
          </button>
        </div>
        <div className="community-intro-art" aria-hidden="true">
          <MessageSquare size={100} strokeWidth={0.7} />
          <div>
            <Sparkles size={31} strokeWidth={1.2} />
          </div>
          <span>BUILD TOGETHER.</span>
        </div>
      </section>
      <div className="community-layout">
        <section>
          <div className="community-filters">
            <div className="topic-tabs" aria-label="Lọc chủ đề">
              {topics.map((item) => (
                <button
                  key={item}
                  onClick={() => setTopic(item)}
                  className={topic === item ? "active" : ""}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="community-sort">
              <select
                aria-label="Sắp xếp bài viết"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="latest">Mới nhất</option>
                <option value="comments">Nhiều bình luận</option>
              </select>
            </label>
          </div>
          <div className="community-search">
            <Search size={16} />
            <input
              aria-label="Tìm bài trong cộng đồng"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm một cuộc thảo luận..."
            />
            <span>{posts.length} bài viết</span>
          </div>
          <div className="community-post-list">
            {posts.map((post) => (
              <PostCard post={post} key={post.id} />
            ))}
            {!posts.length && (
              <div className="panel">
                <EmptyState
                  icon={<MessageCircle size={28} />}
                  title="Chưa có cuộc thảo luận phù hợp"
                  description="Thử chủ đề khác hoặc trở thành người mở đầu bằng một bài chia sẻ."
                  action={
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setTopic("Tất cả");
                        setQuery("");
                      }}
                    >
                      Xem tất cả bài viết
                    </button>
                  }
                />
              </div>
            )}
          </div>
        </section>
        <aside className="community-sidebar">
          <CommunityGuidelines />
          <div className="panel topic-sidebar">
            <h3>Chủ đề bạn có thể thích</h3>
            {topics.slice(1).map((item) => (
              <button
                key={item}
                onClick={() => {
                  setTopic(item);
                  window.scrollTo({ top: 350, behavior: "smooth" });
                }}
              >
                <span>#</span>
                {item}
                <small>
                  {app.posts.filter((post) => !post.hidden && post.topic === item).length}
                </small>
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
          <a className="community-build-card" href="#/tai-khoan?tab=builds">
            <img src="/images/hero-pc.webp" alt="Góc máy tính" />
            <div>
              <span>CHIA SẺ CẤU HÌNH</span>
              <h3>Build của bạn</h3>
              <p>Tạo snapshot từ cấu hình PC đã lưu.</p>
              <strong>
                Mở cấu hình
                <ArrowRight size={14} />
              </strong>
            </div>
          </a>
        </aside>
      </div>
    </div>
  );
}

function PostCard({ post }: { post: Post }) {
  return (
    <article className={`post-card panel ${post.image ? "post-card-with-image" : ""}`}>
      <div className="post-card-content">
        <div className="post-card-author">
          <Avatar person={post.author} size="small" />
          <span>{post.author.name}</span>
          <i>·</i>
          <span>{post.time}</span>
          <span className="post-topic">{post.topic}</span>
        </div>
        <a href={`#/bai-viet/${post.id}`}>
          <h2>{post.title}</h2>
        </a>
        <p>{post.body.slice(0, 160)}...</p>
        <div className="post-card-bottom">
          <a href={`#/bai-viet/${post.id}`}>
            <MessageCircle size={14} />
            {post.commentCount ?? post.comments.length} bình luận
          </a>
          <a href={`#/bai-viet/${post.id}`}>
            Đọc tiếp
            <ArrowRight size={13} />
          </a>
        </div>
      </div>
      {post.image && (
        <a className="post-card-cover" href={`#/bai-viet/${post.id}`}>
          <img src={post.image} alt="Góc PC do thành viên chia sẻ" />
        </a>
      )}
    </article>
  );
}

export function PostDetail({ id }: { id: string }) {
  const app = useApp();
  const [remotePost, setRemotePost] = useState<Post | null>(null);
  const post = app.posts.find((item) => item.id === id) || remotePost;
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (post) return;
    let active = true;
    void api<Post>(`community/posts/${encodeURIComponent(id)}`).then((row) => {
      if (active) { setRemotePost(row); app.setPosts((previous) => [row, ...previous.filter((item) => item.id !== row.id)]); }
    }).catch(() => { if (active) setRemotePost(null); });
    return () => { active = false; };
  }, [id, post, app.setPosts]);
  if (!post || post.hidden)
    return (
      <div className="container page-shell">
        <EmptyState
          icon={<CircleAlert size={28} />}
          title={post?.hidden ? "Bài viết đang được ẩn" : "Không tìm thấy bài viết"}
          description="Nội dung có thể đang được điều phối hoặc đường dẫn không còn chính xác."
          action={
            <a className="btn btn-primary" href="#/cong-dong">
              Quay lại cộng đồng
            </a>
          }
        />
      </div>
    );
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!app.requireAuth()) return;
    if (comment.trim().length < 3) {
      setError("Bình luận cần ít nhất 3 ký tự.");
      return;
    }
    try {
      const row = await api<{ id: string; author: string; initials: string; text: string; time: string }>(`community/posts/${encodeURIComponent(id)}/comments`, { method: "POST", body: body({ text: comment.trim() }) });
      app.setPosts((previous) => previous.map((item) => item.id === id ? { ...item, comments: [...item.comments, row], commentCount: (item.commentCount ?? item.comments.length) + 1 } : item));
      setComment(""); setError(""); app.notify("Đã thêm bình luận.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không gửi được bình luận."); }
  }
  return (
    <div className="container page-shell post-detail-page">
      <Breadcrumb items={[{ label: "Cộng đồng", href: "#/cong-dong" }, { label: post.topic }]} />
      <div className="community-layout">
        <article className="post-detail panel">
          <div className="post-detail-head">
            <span className="post-topic">{post.topic}</span>
            <h1>{post.title}</h1>
            <div className="article-author">
              <Avatar person={post.author} />
              <div>
                <strong>{post.author.name}</strong>
                <span>{post.time} · Bài chia sẻ từ thành viên</span>
              </div>
              <button
                className="icon-button"
                onClick={() => app.openReport({ id, type: "post", title: post.title })}
                aria-label="Báo cáo bài viết"
              >
                <Flag size={16} />
              </button>
            </div>
          </div>
          {post.image && (
            <img className="post-detail-cover" src={post.image} alt="Góc setup PC của người viết" />
          )}
          <div className="post-detail-body">
            <p>{post.body}</p>
            <div className="article-endnote">
              <Info size={15} />
              Nội dung thể hiện góc nhìn cá nhân, không phải cam kết từ PCBuild.
            </div>
          </div>
          <section className="comments-section">
            <h2>
              Bình luận <span>{post.comments.length}</span>
            </h2>
            {app.loggedIn ? (
              <form className="comment-form" onSubmit={submit}>
                <Avatar person={app.user} />
                <div>
                  <textarea
                    aria-label="Viết bình luận"
                    value={comment}
                    onChange={(e) => {
                      setComment(e.target.value);
                      setError("");
                    }}
                    maxLength={2000}
                    rows={3}
                    placeholder="Thêm góc nhìn của bạn vào cuộc thảo luận..."
                  />
                  {error && (
                    <p className="field-message" role="alert">
                      {error}
                    </p>
                  )}
                  <div>
                    <span>Tôn trọng nhau, cùng chia sẻ.</span>
                    <button className="btn btn-primary btn-small" type="submit">
                      <Send size={13} />
                      Gửi bình luận
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="comment-guest">
                <MessageCircle size={22} />
                <span>Đăng nhập để tham gia cuộc thảo luận.</span>
                <button className="btn btn-primary btn-small" onClick={app.openAuth}>
                  Đăng nhập
                </button>
              </div>
            )}
            <div className="comments-list">
              {post.comments.map((item) => (
                <div className="comment" key={item.id}>
                  <Avatar person={{ initials: item.initials, color: "blue" }} />
                  <div>
                    <div>
                      <strong>{item.author}</strong>
                      <span>{item.time}</span>
                    </div>
                    <p>{item.text}</p>
                  </div>
                </div>
              ))}
              {!post.comments.length && (
                <p className="no-comments">
                  Chưa có bình luận. Hãy là người đầu tiên chia sẻ góc nhìn.
                </p>
              )}
            </div>
          </section>
        </article>
        <aside className="community-sidebar">
          <CommunityGuidelines />
          <div className="panel related-posts">
            <h3>Tiếp tục khám phá</h3>
            {app.posts
              .filter((item) => item.id !== id && !item.hidden)
              .slice(0, 3)
              .map((item) => (
                <a href={`#/bai-viet/${item.id}`} key={item.id}>
                  <span>{item.topic}</span>
                  <strong>{item.title}</strong>
                  <small>
                    <MessageCircle size={11} />
                    {item.comments.length} bình luận
                  </small>
                </a>
              ))}
          </div>
        </aside>
      </div>
      <div className="mt-7">
        <BackLink href="#/cong-dong" label="Quay lại cộng đồng" />
      </div>
    </div>
  );
}

export function CreatePost() {
  const app = useApp();
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("Góc setup");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!app.loggedIn)
    return (
      <div className="container page-shell">
        <EmptyState
          icon={<LogIn size={28} />}
          title="Chia sẻ bắt đầu từ một kết nối"
          description="Đăng nhập để tạo bài viết và bình luận cùng cộng đồng."
          action={
            <button className="btn btn-primary" onClick={app.openAuth}>
              Đăng nhập
            </button>
          }
        />
      </div>
    );
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (title.trim().length < 8) next.title = "Tiêu đề cần ít nhất 8 ký tự.";
    if (body.trim().length < 30) next.body = "Hãy chia sẻ ít nhất 30 ký tự.";
    setErrors(next);
    if (Object.keys(next).length) {
      setPreview(false);
      return;
    }
    app.confirm({
      title: "Chia sẻ bài viết với cộng đồng?",
      description:
        "Bài viết sẽ hiển thị công khai trong cộng đồng. Hãy tôn trọng người khác và không chia sẻ thông tin riêng tư.",
      label: "Xác nhận đăng bài",
      onConfirm: async () => {
        try {
          const post = await api<Post>("community/posts", { method: "POST", body: JSON.stringify({ title: title.trim(), topic, body: body.trim() }) });
          app.setPosts((previous) => [post, ...previous.filter((item) => item.id !== post.id)]);
          app.notify("Đã đăng bài chia sẻ."); navigate(`/bai-viet/${post.id}`);
        } catch (failure) { app.notify(failure instanceof Error ? failure.message : "Không đăng được bài viết.", true); }
      },
    });
  }
  return (
    <div className="container page-shell">
      <Breadcrumb items={[{ label: "Cộng đồng", href: "#/cong-dong" }, { label: "Viết bài" }]} />
      <PageHeading
        title="Một chia sẻ, thêm một góc nhìn"
        description="Kinh nghiệm, câu hỏi hay góc setup — cộng đồng luôn có chỗ cho câu chuyện của bạn."
      />
      <div className="community-layout">
        <form className="panel compose-post" onSubmit={submit} noValidate>
          <div className="compose-toolbar">
            <span>
              <PenLine size={16} />
              Bài viết mới
            </span>
            <button
              type="button"
              className={`btn btn-small ${preview ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setPreview(!preview)}
            >
              {preview ? (
                <>
                  <PenLine size={14} />
                  Chỉnh sửa
                </>
              ) : (
                <>
                  <Eye size={14} />
                  Xem trước
                </>
              )}
            </button>
          </div>
          {preview ? (
            <div className="compose-preview">
              <span className="post-topic">{topic}</span>
              <h1>{title || "Tiêu đề bài viết của bạn"}</h1>
              <div className="flex items-center gap-2 mt-4 mb-7">
                <Avatar person={app.user} />
                <span className="muted text-xs">{app.user.name}</span>
              </div>
              <p className="description-text">{body || "Nội dung bài viết sẽ xuất hiện ở đây."}</p>
            </div>
          ) : (
            <>
              <Field label="Tiêu đề" required htmlFor="post-title" error={errors.title}>
                <input
                  id="post-title"
                  value={title}
                  maxLength={160}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Bạn muốn chia sẻ điều gì với cộng đồng?"
                />
              </Field>
              <Field label="Chủ đề" required htmlFor="post-topic">
                <select id="post-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                  {topics.slice(1).map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </Field>
              <Field
                label="Nội dung bài viết"
                required
                htmlFor="post-body"
                error={errors.body}
                hint={`${body.length}/10000 ký tự · Tối thiểu 30 ký tự.`}
              >
                <textarea
                  id="post-body"
                  value={body}
                  maxLength={10000}
                  rows={12}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hãy bắt đầu câu chuyện của bạn..."
                />
              </Field>
            </>
          )}
          <div className="notice">
            <Info size={16} />
            <span>
              Bài viết không tự chuyển build riêng thành tin đăng. Nếu muốn bán linh kiện, hãy tạo
              và xác nhận tin riêng trong Chợ PC.
            </span>
          </div>
          <div className="compose-actions">
            <a href="#/cong-dong" className="btn btn-ghost">
              <ArrowLeft size={15} />
              Quay lại
            </a>
            <button className="btn btn-primary" type="submit">
              Đăng bài chia sẻ
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
        <aside className="community-sidebar">
          <CommunityGuidelines />
          <div className="notice">
            <Info size={16} />
            <span>
              Bài viết và bình luận được lưu trong hệ thống PCBuild.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
