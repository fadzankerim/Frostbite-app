import { createBrowserRouter } from 'react-router';

import { GuestOnly, RequireAuth, RequireHiker, RequireRole } from './components/guards';
import { Layout } from './components/Layout';
import { LoginPage, PasswordResetPage, RegisterPage } from './pages/AuthPages';
import { ClubDetailPage, ClubsPage } from './pages/ClubPages';
import { ClubRequestPage } from './pages/ClubRequestPage';
import { GuideCalendarPage } from './pages/GuideCalendarPage';
import { GuideDashboardPage, GuideTourPage } from './pages/GuidePages';
import { HikerProfilePage } from './pages/HikerProfilePage';
import {
  ManageDashboardTab, ManageGuidesTab, ManageIndexPage, ManageLayout, ManageMembersTab, ManageProfileTab,
  ManageTourCreate, ManageTourDetail, ManageTourEdit, ManageToursTab,
} from './pages/ManagePages';
import { ManageTourShare } from './pages/ManageSharePage';
import { SystemAuditTab, SystemClubsTab, SystemDashboardTab, SystemLayout, SystemUsersTab } from './pages/SystemPages';
import { MyMembershipsPage, MyRegistrationsPage, SelectionPage } from './pages/HikerPages';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import {
  SettingsDataTab, SettingsIndex, SettingsLayout, SettingsNotificationsTab, SettingsPersonalTab, SettingsPrivacyTab,
  SettingsProfileTab, SettingsSecurityTab,
} from './pages/SettingsPages';
import { UnsubscribePage } from './pages/UnsubscribePage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ErrorPage, ForbiddenPage, NotFoundPage } from './pages/StatusPages';
import { TourDetailPage } from './pages/TourDetailPage';
import { ToursPage } from './pages/ToursPage';

export const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      errorElement: <ErrorPage />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'ture', element: <ToursPage /> },
        { path: 'ture/:id', element: <TourDetailPage /> },
        { path: 'drustva', element: <ClubsPage /> },
        { path: 'drustva/novo', element: <RequireHiker><ClubRequestPage /></RequireHiker> },
        { path: 'drustva/:id', element: <ClubDetailPage /> },
        { path: 'prijava', element: <GuestOnly><LoginPage /></GuestOnly> },
        { path: 'registracija', element: <GuestOnly><RegisterPage /></GuestOnly> },
        { path: 'lozinka/zaboravljena', element: <GuestOnly><PasswordResetPage /></GuestOnly> },
        { path: 'profil', element: <RequireAuth><ProfilePage /></RequireAuth> },
        {
          path: 'postavke',
          element: <RequireAuth><SettingsLayout /></RequireAuth>,
          children: [
            { index: true, element: <SettingsIndex /> },
            { path: 'profil', element: <SettingsProfileTab /> },
            { path: 'licni-podaci', element: <SettingsPersonalTab /> },
            { path: 'sigurnost', element: <SettingsSecurityTab /> },
            { path: 'obavjestenja', element: <SettingsNotificationsTab /> },
            { path: 'privatnost', element: <SettingsPrivacyTab /> },
            { path: 'podaci', element: <SettingsDataTab /> },
          ],
        },
        { path: 'planinari/:id', element: <RequireAuth><HikerProfilePage /></RequireAuth> },
        { path: 'obavjestenja/odjava', element: <UnsubscribePage /> },
        { path: 'odabir', element: <SelectionPage /> },
        { path: 'moje-prijave', element: <RequireHiker><MyRegistrationsPage /></RequireHiker> },
        { path: 'moja-clanstva', element: <RequireHiker><MyMembershipsPage /></RequireHiker> },
        { path: 'vodic', element: <RequireRole role="guide"><GuideDashboardPage /></RequireRole> },
        { path: 'vodic/kalendar', element: <RequireRole role="guide"><GuideCalendarPage /></RequireRole> },
        { path: 'vodic/ture/:id', element: <RequireRole role="guide"><GuideTourPage /></RequireRole> },
        { path: 'upravljanje', element: <RequireRole role="clubAdmin"><ManageIndexPage /></RequireRole> },
        {
          path: 'upravljanje/:clubId',
          element: <RequireRole role="clubAdmin"><ManageLayout /></RequireRole>,
          children: [
            { index: true, element: <ManageDashboardTab /> },
            { path: 'ture', element: <ManageToursTab /> },
            { path: 'ture/nova', element: <ManageTourCreate /> },
            { path: 'ture/:tourId', element: <ManageTourDetail /> },
            { path: 'ture/:tourId/uredi', element: <ManageTourEdit /> },
            { path: 'ture/:tourId/podijeli', element: <ManageTourShare /> },
            { path: 'vodici', element: <ManageGuidesTab /> },
            { path: 'clanovi', element: <ManageMembersTab /> },
            { path: 'profil', element: <ManageProfileTab /> },
          ],
        },
        {
          path: 'sistem',
          element: <RequireRole role="systemAdmin"><SystemLayout /></RequireRole>,
          children: [
            { index: true, element: <SystemDashboardTab /> },
            { path: 'drustva', element: <SystemClubsTab /> },
            { path: 'korisnici', element: <SystemUsersTab /> },
            { path: 'evidencija', element: <SystemAuditTab /> },
          ],
        },
        { path: 'zabranjeno', element: <ForbiddenPage /> },
        { path: 'privatnost', element: <PrivacyPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
);
