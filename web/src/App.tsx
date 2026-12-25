import { tLocale } from "@/core/i18n";
import { Suspense, lazy } from "react";
import { AppShell } from "@/components/AppShell";
import { AppProvider, useApp } from "@/core/app-context";
import { isDeveloperRoutePath } from "@/core/developer-easter-egg";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import { HomePage } from "@/pages/HomePage";
import { MigrationPlaceholderPage } from "@/pages/MigrationPlaceholderPage";

const LawBoardPage = lazy(() =>
  import("@/pages/LawBoardPage").then((m) => ({ default: m.LawBoardPage })),
);
const OutputCalculatorPage = lazy(() =>
  import("@/pages/OutputCalculatorPage").then((m) => ({ default: m.OutputCalculatorPage })),
);
const IndustryPlannerPage = lazy(() =>
  import("@/pages/IndustryPlannerPage").then((m) => ({ default: m.IndustryPlannerPage })),
);
const CompanySolverPage = lazy(() =>
  import("@/pages/CompanySolverPage").then((m) => ({ default: m.CompanySolverPage })),
);
const CompanyComposerPage = lazy(() =>
  import("@/pages/CompanyComposerPage").then((m) => ({ default: m.CompanyComposerPage })),
);
const RegionBoardPage = lazy(() =>
  import("@/pages/RegionBoardPage").then((m) => ({ default: m.RegionBoardPage })),
);
const CountryBoardPage = lazy(() =>
  import("@/pages/CountryBoardPage").then((m) => ({ default: m.CountryBoardPage })),
);
const CultureBoardPage = lazy(() =>
  import("@/pages/CultureBoardPage").then((m) => ({ default: m.CultureBoardPage })),
);
const ReligionBoardPage = lazy(() =>
  import("@/pages/ReligionBoardPage").then((m) => ({ default: m.ReligionBoardPage })),
);
const InterestGroupBoardPage = lazy(() =>
  import("@/pages/InterestGroupBoardPage").then((m) => ({ default: m.InterestGroupBoardPage })),
);
const IdeologyBoardPage = lazy(() =>
  import("@/pages/IdeologyBoardPage").then((m) => ({ default: m.IdeologyBoardPage })),
);
const PartyBoardPage = lazy(() =>
  import("@/pages/PartyBoardPage").then((m) => ({ default: m.PartyBoardPage })),
);
const BuildingBoardPage = lazy(() =>
  import("@/pages/BuildingBoardPage").then((m) => ({ default: m.BuildingBoardPage })),
);
const GoodsBoardPage = lazy(() =>
  import("@/pages/GoodsBoardPage").then((m) => ({ default: m.GoodsBoardPage })),
);
const CompanyBoardPage = lazy(() =>
  import("@/pages/CompanyBoardPage").then((m) => ({ default: m.CompanyBoardPage })),
);
const SocietyContentBoardPage = lazy(() =>
  import("@/pages/SocietyContentBoardPage").then((m) => ({ default: m.SocietyContentBoardPage })),
);
const TechnologyBoardPage = lazy(() =>
  import("@/pages/TechnologyBoardPage").then((m) => ({ default: m.TechnologyBoardPage })),
);
const TechSimulatorPage = lazy(() =>
  import("@/pages/TechSimulatorPage").then((m) => ({ default: m.TechSimulatorPage })),
);
const CharacterBoardPage = lazy(() =>
  import("@/pages/CharacterBoardPage").then((m) => ({ default: m.CharacterBoardPage })),
);
const MilitaryBoardPage = lazy(() =>
  import("@/pages/MilitaryBoardPage").then((m) => ({ default: m.MilitaryBoardPage })),
);
const StateStatisticsPage = lazy(() =>
  import("@/pages/StateStatisticsPage").then((m) => ({ default: m.StateStatisticsPage })),
);
const AchievementBoardPage = lazy(() =>
  import("@/pages/AchievementBoardPage").then((m) => ({ default: m.AchievementBoardPage })),
);
const PopQualificationsPage = lazy(() =>
  import("@/pages/PopQualificationsPage").then((m) => ({ default: m.PopQualificationsPage })),
);
const NewsBoardPage = lazy(() =>
  import("@/pages/NewsBoardPage").then((m) => ({ default: m.NewsBoardPage })),
);
const AboutPage = lazy(() =>
  import("@/pages/AboutPage").then((m) => ({ default: m.AboutPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const SearchPage = lazy(() =>
  import("@/pages/SearchPage").then((m) => ({ default: m.SearchPage })),
);
const GalleryPage = lazy(() =>
  import("@/pages/GalleryPage").then((m) => ({ default: m.GalleryPage })),
);
const PatchDiffPage = lazy(() =>
  import("@/pages/PatchDiffPage").then((m) => ({ default: m.PatchDiffPage })),
);
const LocalizationLookupPage = lazy(() =>
  import("@/pages/LocalizationLookupPage").then((m) => ({ default: m.LocalizationLookupPage })),
);
const ModifiersBoardPage = lazy(() =>
  import("@/pages/ModifiersBoardPage").then((m) => ({ default: m.ModifiersBoardPage })),
);
const DeveloperProfilePage = lazy(() =>
  import("@/pages/DeveloperProfilePage").then((m) => ({ default: m.DeveloperProfilePage })),
);

function RouteFallback() {
  const { locale } = useApp();
  return (
    <div className="v2-card">
      <p className="v2-muted" style={{ margin: 0 }}>
        {tLocale(locale, "v2.ui.a75d7df7", "Loading module…")}
      </p>
    </div>
  );
}

function RouteView() {
  const { route, manifest } = useApp();
  const path = route.routePath;

  if (path === "/" || path === "/home") {
    return <HomePage />;
  }
  if (isDeveloperRoutePath(path)) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <DeveloperProfilePage />
      </Suspense>
    );
  }
  if (!isRouteSupportedBySite(manifest, path)) {
    return <MigrationPlaceholderPage />;
  }
  if (path === "/search" || path.startsWith("/search/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <SearchPage />
      </Suspense>
    );
  }
  if (path === "/diff" || path.startsWith("/diff/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <PatchDiffPage />
      </Suspense>
    );
  }
  if (path === "/loc" || path.startsWith("/loc/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LocalizationLookupPage />
      </Suspense>
    );
  }
  if (path === "/modifiers" || path.startsWith("/modifiers/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <ModifiersBoardPage />
      </Suspense>
    );
  }
  if (path === "/about" || path.startsWith("/about/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <AboutPage />
      </Suspense>
    );
  }
  if (path === "/settings" || path.startsWith("/settings/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <SettingsPage />
      </Suspense>
    );
  }
  if (path === "/law" || path.startsWith("/law/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LawBoardPage />
      </Suspense>
    );
  }
  if (path === "/building/output" || path.startsWith("/building/output/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <OutputCalculatorPage />
      </Suspense>
    );
  }
  if (path === "/building/planner" || path.startsWith("/building/planner/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <IndustryPlannerPage />
      </Suspense>
    );
  }
  if (path === "/building" || path.startsWith("/building/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <BuildingBoardPage />
      </Suspense>
    );
  }
  if (
    path === "/goods" ||
    path.startsWith("/goods/") ||
    path === "/pop/needs" ||
    path.startsWith("/pop/needs/")
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <GoodsBoardPage />
      </Suspense>
    );
  }
  if (path === "/company/solver" || path.startsWith("/company/solver/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CompanySolverPage />
      </Suspense>
    );
  }
  if (path === "/company/composer" || path.startsWith("/company/composer/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CompanyComposerPage />
      </Suspense>
    );
  }
  if (path === "/company" || path.startsWith("/company/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CompanyBoardPage />
      </Suspense>
    );
  }
  if (path === "/region/statistics" || path.startsWith("/region/statistics/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <StateStatisticsPage />
      </Suspense>
    );
  }
  if (
    path === "/region" ||
    path.startsWith("/region/") ||
    path === "/state-region" ||
    path.startsWith("/state-region/") ||
    path === "/strategic-region" ||
    path.startsWith("/strategic-region/") ||
    path === "/geographic-region" ||
    path.startsWith("/geographic-region/") ||
    path === "/culture/incorporation"
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <RegionBoardPage />
      </Suspense>
    );
  }
  if (path === "/country" || path.startsWith("/country/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CountryBoardPage />
      </Suspense>
    );
  }
  if (path === "/culture" || path.startsWith("/culture/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CultureBoardPage />
      </Suspense>
    );
  }
  if (path === "/religion" || path.startsWith("/religion/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <ReligionBoardPage />
      </Suspense>
    );
  }
  if (path === "/interest-group" || path.startsWith("/interest-group/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <InterestGroupBoardPage />
      </Suspense>
    );
  }
  if (path === "/ideology" || path.startsWith("/ideology/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <IdeologyBoardPage />
      </Suspense>
    );
  }
  if (path === "/party" || path.startsWith("/party/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <PartyBoardPage />
      </Suspense>
    );
  }
  if (
    path === "/journal" ||
    path.startsWith("/journal/") ||
    path === "/event" ||
    path.startsWith("/event/") ||
    path === "/decision" ||
    path.startsWith("/decision/") ||
    path === "/content" ||
    path.startsWith("/content/")
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <SocietyContentBoardPage />
      </Suspense>
    );
  }
  if (path === "/technology/simulator" || path.startsWith("/technology/simulator/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <TechSimulatorPage />
      </Suspense>
    );
  }
  if (path === "/technology" || path.startsWith("/technology/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <TechnologyBoardPage />
      </Suspense>
    );
  }
  if (path === "/character" || path.startsWith("/character/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <CharacterBoardPage />
      </Suspense>
    );
  }
  if (path === "/military" || path.startsWith("/military/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <MilitaryBoardPage />
      </Suspense>
    );
  }
  if (path === "/gallery" || path.startsWith("/gallery/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <GalleryPage />
      </Suspense>
    );
  }
  if (path === "/achievement" || path.startsWith("/achievement/")) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <AchievementBoardPage />
      </Suspense>
    );
  }
  if (
    path === "/pops" ||
    path.startsWith("/pops/") ||
    path === "/pop" ||
    path.startsWith("/pop/") ||
    path === "/qualifications" ||
    path.startsWith("/qualifications/")
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <PopQualificationsPage />
      </Suspense>
    );
  }
  if (
    manifest.modules.showNews &&
    (path === "/news" ||
      path.startsWith("/news/") ||
      path === "/changelog" ||
      path.startsWith("/changelog/"))
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <NewsBoardPage />
      </Suspense>
    );
  }
  return <MigrationPlaceholderPage />;
}

export function App() {
  return (
    <AppProvider>
      <AppShell>
        <RouteView />
      </AppShell>
    </AppProvider>
  );
}
