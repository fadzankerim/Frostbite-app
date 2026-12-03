import { createBrowserRouter, Navigate } from 'react-router';

import { GuestOnly, RequireAuth, RequireHiker, RequireRole } from './components/guards';
import { Layout } from './components/Layout';
import { LoginPage, PasswordResetPage, RegisterPage } from './pages/AuthPages';
import { ClubDetailPage, ClubsPage } from './pages/ClubPages';
import { HomePage } from './pages/HomePage';
import { ErrorPage, ForbiddenPage, NotFoundPage } from './pages/StatusPages';
import { TourDetailPage } from './pages/TourDetailPage';
import { ToursPage } from './pages/ToursPage';
import { page } from './lib/lazyPage';

// Javne stranice (početna, ture, društva, prijava) su u glavnom dijelu builda. Ostale se
// učitavaju tek kad se otvore: posjetilac ne preuzima panele vodiča, društva i sistema.
const clubRequest = () => import('./pages/ClubRequestPage');
const guideCalendar = () => import('./pages/GuideCalendarPage');
const guide = () => import('./pages/GuidePages');
const hikerProfile = () => import('./pages/HikerProfilePage');
const manage = () => import('./pages/ManagePages');
const manageShare = () => import('./pages/ManageSharePage');
const manageCalendar = () => import('./pages/ManageCalendarTab');
const organizer = () => import('./pages/OrganizerPages');
const system = () => import('./pages/SystemPages');
const hiker = () => import('./pages/HikerPages');
const profile = () => import('./pages/ProfilePage');
const settings = () => import('./pages/SettingsPages');
const unsubscribe = () => import('./pages/UnsubscribePage');
const privacy = () => import('./pages/PrivacyPage');
const onboarding = () => import('./pages/OnboardingPage');
const field = () => import('./pages/FieldPages');
const rides = () => import('./pages/RidesPage');
const ClubRequestPage = page(clubRequest, 'ClubRequestPage');
const GuideCalendarPage = page(guideCalendar, 'GuideCalendarPage');
const GuideDashboardPage = page(guide, 'GuideDashboardPage');
const GuideTourPage = page(guide, 'GuideTourPage');
const HikerProfilePage = page(hikerProfile, 'HikerProfilePage');
const ManageDashboardTab = page(manage, 'ManageDashboardTab');
const ManageCalendarTab = page(manageCalendar, 'ManageCalendarTab');
const ManageGuidesTab = page(manage, 'ManageGuidesTab');
const ManageIndexPage = page(manage, 'ManageIndexPage');
const ManageLayout = page(manage, 'ManageLayout');
const ManageMembersTab = page(manage, 'ManageMembersTab');
const ManageProfileTab = page(manage, 'ManageProfileTab');
const ManageTourCreate = page(manage, 'ManageTourCreate');
const ManageTourDetail = page(manage, 'ManageTourDetail');
const ManageTourEdit = page(manage, 'ManageTourEdit');
const ManageToursTab = page(manage, 'ManageToursTab');
const ManageTourShare = page(manageShare, 'ManageTourShare');
const SystemAuditTab = page(system, 'SystemAuditTab');
const OrganizerRequestPage = page(organizer, 'OrganizerRequestPage');
const SystemOrganizersTab = page(organizer, 'SystemOrganizersTab');
const SystemReviewsTab = page(system, 'SystemReviewsTab');
const OrganizerLayout = page(organizer, 'OrganizerLayout');
const OrganizerEarningsTab = page(organizer, 'OrganizerEarningsTab');
const SystemClubsTab = page(system, 'SystemClubsTab');
const SystemDashboardTab = page(system, 'SystemDashboardTab');
const SystemLayout = page(system, 'SystemLayout');
const SystemUsersTab = page(system, 'SystemUsersTab');
const MyMembershipsPage = page(hiker, 'MyMembershipsPage');
const MyRegistrationsPage = page(hiker, 'MyRegistrationsPage');
const SelectionPage = page(hiker, 'SelectionPage');
const ProfilePage = page(profile, 'ProfilePage');
const SettingsDataTab = page(settings, 'SettingsDataTab');
const SettingsIndex = page(settings, 'SettingsIndex');
const SettingsLayout = page(settings, 'SettingsLayout');
const SettingsNotificationsTab = page(settings, 'SettingsNotificationsTab');
const SettingsPersonalTab = page(settings, 'SettingsPersonalTab');
const SettingsPrivacyTab = page(settings, 'SettingsPrivacyTab');
const SettingsProfileTab = page(settings, 'SettingsProfileTab');
const SettingsSecurityTab = page(settings, 'SettingsSecurityTab');
const UnsubscribePage = page(unsubscribe, 'UnsubscribePage');
const PrivacyPage = page(privacy, 'PrivacyPage');
const OnboardingPage = page(onboarding, 'OnboardingPage');
const FieldListPage = page(field, 'FieldListPage');
const FieldTourPage = page(field, 'FieldTourPage');
const RidesPage = page(rides, 'RidesPage');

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
        { path: 'dobrodosli', element: <RequireAuth><OnboardingPage /></RequireAuth> },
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
        { path: 'vodic/samostalno', element: <RequireHiker><OrganizerRequestPage /></RequireHiker> },
        {
          path: 'organizator',
          element: <RequireRole role="organizer"><OrganizerLayout /></RequireRole>,
          children: [
            { index: true, element: <Navigate to="zarada" replace /> },
            { path: 'zarada', element: <OrganizerEarningsTab /> },
            { path: 'ture', element: <ManageToursTab /> },
            { path: 'kalendar', element: <ManageCalendarTab /> },
            { path: 'ture/nova', element: <ManageTourCreate /> },
            { path: 'ture/:tourId', element: <ManageTourDetail /> },
            { path: 'ture/:tourId/uredi', element: <ManageTourEdit /> },
            { path: 'ture/:tourId/podijeli', element: <ManageTourShare /> },
          ],
        },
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
            { path: 'kalendar', element: <ManageCalendarTab /> },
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
            { path: 'vodici', element: <SystemOrganizersTab /> },
            { path: 'recenzije', element: <SystemReviewsTab /> },
            { path: 'evidencija', element: <SystemAuditTab /> },
          ],
        },
        { path: 'zabranjeno', element: <ForbiddenPage /> },
        { path: 'privatnost', element: <PrivacyPage /> },
        // bez RequireAuth: radi i bez signala (sesija se tada ne može provjeriti); podaci su u kešu uređaja
        { path: 'prevoz/:tourId', element: <RequireAuth><RidesPage /></RequireAuth> },
        { path: 'teren', element: <FieldListPage /> },
        { path: 'teren/:id', element: <FieldTourPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
);
