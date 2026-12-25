import { Compass } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { createBrowserRouter, Link, RouterProvider, type RouteObject } from "react-router-dom";
import { FeedbackProvider } from "./components/feedback";
import { Layout } from "./components/Layout";
import { Button, Card, Empty, Loading } from "./components/ui";
import { useAccountMode } from "./lib/account";
import { rememberWhereTo, useMe, useSignedIn } from "./lib/auth";
import Landing from "./pages/Landing";
import Overview from "./pages/Overview";
import SignIn from "./pages/SignIn";

const Markets = lazy(() => import("./pages/Markets"));
const Instrument = lazy(() => import("./pages/Instrument"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Predictions = lazy(() => import("./pages/Predictions"));
const Validation = lazy(() => import("./pages/Validation"));
const System = lazy(() => import("./pages/System"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Events = lazy(() => import("./pages/Events"));
const Portfolio = lazy(() => import("./pages/Portfolio"));
const RealAccount = lazy(() => import("./pages/RealAccount"));
const RealTrades = lazy(() => import("./pages/RealTrades"));
const Options = lazy(() => import("./pages/Options"));
const AutoTrader = lazy(() => import("./pages/AutoTrader"));
const TradeHistory = lazy(() => import("./pages/TradeHistory"));
const TradeReportPage = lazy(() => import("./pages/TradeHistory").then((m) => ({ default: m.TradeReportPage })));
const Strategies = lazy(() => import("./pages/Strategies"));
const Learning = lazy(() => import("./pages/Learning"));
const Research = lazy(() => import("./pages/Research"));
const Intelligence = lazy(() => import("./pages/Intelligence"));
const NiftyOptions = lazy(() => import("./pages/NiftyOptions"));
const StrategyTrial = lazy(() => import("./pages/StrategyTrial"));
const OptionsTrial = lazy(() => import("./pages/OptionsTrial"));
const TradeIntelligence = lazy(() => import("./pages/TradeIntelligence"));
const ControlRoom = lazy(() => import("./pages/ControlRoom"));
const AgentsList = lazy(() => import("./pages/Agents").then((m) => ({ default: m.AgentsList })));
const AgentDetail = lazy(() => import("./pages/Agents").then((m) => ({ default: m.AgentDetail })));
const Users = lazy(() => import("./pages/Users"));
const Profile = lazy(() => import("./pages/Profile"));
const AgentBuilder = lazy(() => import("./pages/Agents").then((m) => ({ default: m.AgentBuilder })));

const page = (el: ReactNode) => <Suspense fallback={<Loading className="min-h-[50vh]" />}>{el}</Suspense>;

function NotFound() {
  return (
    <Card>
      <Empty
        title="This page does not exist"
        icon={<Compass className="size-5" />}
        action={
          <Link to="/">
            <Button variant="primary">Back to the overview</Button>
          </Link>
        }
      >
        Use the menu on the left, or search for an instrument at the top.
      </Empty>
    </Card>
  );
}

/** The portfolio of the account in use: the real Upstox account (admin, on Real) or the paper one. */
function PortfolioOfAccount() {
  const m = useAccountMode();
  const me = useMe();
  return m?.mode === "real" && me?.role === "admin" ? <RealAccount /> : <Portfolio />;
}

const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Overview /> },
      { path: "/markets", element: page(<Markets />) },
      { path: "/instrument/:symbol", element: page(<Instrument />) },
      { path: "/assistant", element: page(<Assistant />) },
      { path: "/predictions", element: page(<Predictions />) },
      { path: "/validation", element: page(<Validation />) },
      { path: "/options", element: page(<Options />) },
      { path: "/portfolio", element: page(<PortfolioOfAccount />) },
      { path: "/account", element: page(<RealAccount />) },
      { path: "/account/trades", element: page(<RealTrades />) },
      { path: "/autotrader", element: page(<AutoTrader />) },
      { path: "/trades", element: page(<TradeHistory />) },
      { path: "/trades/:id", element: page(<TradeReportPage />) },
      { path: "/strategies", element: page(<Strategies />) },
      { path: "/learning", element: page(<Learning />) },
      { path: "/research", element: page(<Research />) },
      { path: "/intelligence", element: page(<Intelligence />) },
      { path: "/nifty-options", element: page(<NiftyOptions />) },
      { path: "/trial", element: page(<StrategyTrial />) },
      { path: "/options-trial", element: page(<OptionsTrial />) },
      { path: "/trade-intelligence", element: page(<TradeIntelligence />) },
      { path: "/control", element: page(<ControlRoom />) },
      { path: "/alerts", element: page(<Alerts />) },
      { path: "/events", element: page(<Events />) },
      { path: "/agents", element: page(<AgentsList />) },
      { path: "/agents/new", element: page(<AgentBuilder />) },
      { path: "/agents/:id", element: page(<AgentDetail />) },
      { path: "/system", element: page(<System />) },
      { path: "/users", element: page(<Users />) },
      { path: "/profile", element: page(<Profile />) },
      { path: "*", element: <NotFound /> },
    ],
  },
];

// Each router is made when it is shown, so it starts from the address the browser has at that moment.
function Dashboard() {
  const [router] = useState(() => createBrowserRouter(routes));
  return <RouterProvider router={router} />;
}

/** Signed out: the landing page first (any address shows it at /, and the page asked for is kept for after the
 * sign-in), and the sign-in page at /signin. */
function PublicSite() {
  const [router] = useState(() => {
    rememberWhereTo();
    return createBrowserRouter([
      { path: "/signin", element: <SignIn /> },
      { path: "*", element: <Landing /> },
    ]);
  });
  return <RouterProvider router={router} />;
}

export default function App() {
  // The landing page first, then the sign-in; the dashboard only after a sign-in (lib/auth.ts).
  const signedIn = useSignedIn();
  return <FeedbackProvider>{signedIn ? <Dashboard /> : <PublicSite />}</FeedbackProvider>;
}
