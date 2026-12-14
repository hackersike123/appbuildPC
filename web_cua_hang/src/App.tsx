import { lazy, Suspense, useEffect } from "react";
import { ArrowRight, SearchX } from "lucide-react";
import { AppProvider, useRoute } from "./context";
import { Layout } from "./components/Layout";
import { EmptyState, Spinner } from "./components/ui";
import Home from "./pages/Home";

const Market = lazy(() => import("./pages/Market"));
const ListingDetail = lazy(() => import("./pages/ListingDetail"));
const CreateListing = lazy(() => import("./pages/CreateListing"));
const Inbox = lazy(() => import("./pages/Inbox"));
const Community = lazy(() => import("./pages/Community"));
const CreatePost = lazy(() =>
  import("./pages/Community").then((module) => ({ default: module.CreatePost })),
);
const PostDetail = lazy(() =>
  import("./pages/Community").then((module) => ({ default: module.PostDetail })),
);
const SharedBuild = lazy(() => import("./pages/SharedBuild"));
const Account = lazy(() => import("./pages/Account"));
const Moderation = lazy(() => import("./pages/Moderation"));

function Website() {
  const { path, params } = useRoute();
  useEffect(() => {
    const name =
      path === "/"
        ? "Build chất riêng. Kết nối đam mê."
        : path === "/cho-pc"
          ? "Chợ linh kiện PC"
          : path === "/dang-tin"
            ? "Đăng tin mới"
            : path.startsWith("/hop-thu")
              ? "Hộp thư marketplace"
              : path.startsWith("/build/")
                ? "Midnight Mint — Build được chia sẻ"
                : path === "/dieu-phoi"
                  ? "Điều phối nội dung"
                  : path === "/tai-khoan"
                    ? "Tài khoản của tôi"
                    : "Cộng đồng PC";
    document.title = `PCBuild — ${name}`;
  }, [path]);
  let page;
  if (path === "/") page = <Home />;
  else if (path === "/cho-pc") page = <Market params={params} />;
  else if (path.startsWith("/tin/")) page = <ListingDetail id={path.split("/")[2]} key={path} />;
  else if (path === "/dang-tin") page = <CreateListing />;
  else if (path === "/hop-thu" || path.startsWith("/hop-thu/"))
    page = <Inbox id={path.split("/")[2]} />;
  else if (path === "/cong-dong") page = <Community params={params} />;
  else if (path.startsWith("/bai-viet/")) page = <PostDetail id={path.split("/")[2]} key={path} />;
  else if (path === "/tao-bai") page = <CreatePost />;
  else if (path.startsWith("/build/share/")) page = <SharedBuild token={path.split("/")[3] || ""} />;
  else if (path === "/tai-khoan") page = <Account params={params} />;
  else if (path === "/dieu-phoi") page = <Moderation />;
  else
    page = (
      <div className="container page-shell">
        <EmptyState
          icon={<SearchX size={30} />}
          title="Bạn vừa lạc khỏi cấu hình một chút."
          description="Đường dẫn này chưa có trong PCBuild. Cùng quay lại tìm mảnh ghép phù hợp nhé."
          action={
            <a className="btn btn-primary" href="#/">
              Về trang chủ
              <ArrowRight size={16} />
            </a>
          }
        />
      </div>
    );
  return (
    <Layout path={path}>
      <Suspense
        fallback={
          <div className="container route-loading" role="status">
            <Spinner label="Đang mở không gian của bạn..." />
          </div>
        }
      >
        {page}
      </Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Website />
    </AppProvider>
  );
}
