import { createBrowserRouter, Navigate } from 'react-router';

import { GuestOnly, RequireAuth, RequireHiker, RequireRole } from './components/guards';
import { Layout } from './components/Layout';
import { ClubDetailPage, ClubsPage } from './pages/ClubPages';
import { HomePage } from './pages/HomePage';
import { ErrorPage, ForbiddenPage, NotFoundPage } from './pages/StatusPages';
import { TourDetailPage } from './pages/TourDetailPage';
import { ToursPage } from './pages/ToursPage';
import { page } from './lib/lazyPage';

// Javne stranice (početna, ture, društva) su u glavnom dijelu builda. Ostale, i prijava i
// registracija, učitavaju se tek kad se otvore: posjetilac ne preuzima panele vodiča, društva
// i sistema, ni forme za prijavu koje većina posjetilaca ne otvori.
const auth = () => import('./pages/AuthPages');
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
const LoginPage = page(auth, 'LoginPage');
const RegisterPage = page(auth, 'RegisterPage');
const PasswordResetPage = page(auth, 'PasswordResetPage');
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
        { handle: { title: 'Ture' }, path: 'ture', element: <ToursPage /> },
        { handle: { title: 'Tura' }, path: 'ture/:id', element: <TourDetailPage /> },
        { handle: { title: 'Društva' }, path: 'drustva', element: <ClubsPage /> },
        { handle: { title: 'Registracija društva' }, path: 'drustva/novo', element: <RequireHiker><ClubRequestPage /></RequireHiker> },
        { handle: { title: 'Društvo' }, path: 'drustva/:id', element: <ClubDetailPage /> },
        { handle: { title: 'Prijava' }, path: 'prijava', element: <GuestOnly><LoginPage /></GuestOnly> },
        { handle: { title: 'Registracija' }, path: 'registracija', element: <GuestOnly><RegisterPage /></GuestOnly> },
        { handle: { title: 'Zaboravljena lozinka' }, path: 'lozinka/zaboravljena', element: <GuestOnly><PasswordResetPage /></GuestOnly> },
        { handle: { title: 'Moj profil' }, path: 'profil', element: <RequireAuth><ProfilePage /></RequireAuth> },
        { handle: { title: 'Dobrodošli' }, path: 'dobrodosli', element: <RequireAuth><OnboardingPage /></RequireAuth> },
        {
          path: 'postavke',
          handle: { title: 'Postavke' },
          element: <RequireAuth><SettingsLayout /></RequireAuth>,
          children: [
            { index: true, element: <SettingsIndex /> },
            { handle: { title: 'Postavke profila' }, path: 'profil', element: <SettingsProfileTab /> },
            { handle: { title: 'Lični podaci' }, path: 'licni-podaci', element: <SettingsPersonalTab /> },
            { handle: { title: 'Sigurnost' }, path: 'sigurnost', element: <SettingsSecurityTab /> },
            { handle: { title: 'Obavještenja' }, path: 'obavjestenja', element: <SettingsNotificationsTab /> },
            { handle: { title: 'Postavke privatnosti' }, path: 'privatnost', element: <SettingsPrivacyTab /> },
            { handle: { title: 'Moji podaci' }, path: 'podaci', element: <SettingsDataTab /> },
          ],
        },
        { handle: { title: 'Profil planinara' }, path: 'planinari/:id', element: <RequireAuth><HikerProfilePage /></RequireAuth> },
        { handle: { title: 'Odjava s obavještenja' }, path: 'obavjestenja/odjava', element: <UnsubscribePage /> },
        { handle: { title: 'Odabrane ture' }, path: 'odabir', element: <SelectionPage /> },
        { handle: { title: 'Moje prijave' }, path: 'moje-prijave', element: <RequireHiker><MyRegistrationsPage /></RequireHiker> },
        { handle: { title: 'Moja članstva' }, path: 'moja-clanstva', element: <RequireHiker><MyMembershipsPage /></RequireHiker> },
        { handle: { title: 'Samostalni vodič' }, path: 'vodic/samostalno', element: <RequireHiker><OrganizerRequestPage /></RequireHiker> },
        {
          path: 'organizator',
          handle: { title: 'Organizator' },
          element: <RequireRole role="organizer"><OrganizerLayout /></RequireRole>,
          children: [
            { index: true, element: <Navigate to="zarada" replace /> },
            { handle: { title: 'Zarada' }, path: 'zarada', element: <OrganizerEarningsTab /> },
            { handle: { title: 'Ture' }, path: 'ture', element: <ManageToursTab /> },
            { handle: { title: 'Kalendar' }, path: 'kalendar', element: <ManageCalendarTab /> },
            { handle: { title: 'Nova tura' }, path: 'ture/nova', element: <ManageTourCreate /> },
            { handle: { title: 'Tura' }, path: 'ture/:tourId', element: <ManageTourDetail /> },
            { handle: { title: 'Uređivanje ture' }, path: 'ture/:tourId/uredi', element: <ManageTourEdit /> },
            { handle: { title: 'Podijeli turu' }, path: 'ture/:tourId/podijeli', element: <ManageTourShare /> },
          ],
        },
        { handle: { title: 'Vodič' }, path: 'vodic', element: <RequireRole role="guide"><GuideDashboardPage /></RequireRole> },
        { handle: { title: 'Kalendar vodiča' }, path: 'vodic/kalendar', element: <RequireRole role="guide"><GuideCalendarPage /></RequireRole> },
        { handle: { title: 'Tura vodiča' }, path: 'vodic/ture/:id', element: <RequireRole role="guide"><GuideTourPage /></RequireRole> },
        { handle: { title: 'Upravljanje' }, path: 'upravljanje', element: <RequireRole role="clubAdmin"><ManageIndexPage /></RequireRole> },
        {
          path: 'upravljanje/:clubId',
          handle: { title: 'Upravljanje društvom' },
          element: <RequireRole role="clubAdmin"><ManageLayout /></RequireRole>,
          children: [
            { index: true, element: <ManageDashboardTab /> },
            { handle: { title: 'Ture' }, path: 'ture', element: <ManageToursTab /> },
            { handle: { title: 'Kalendar' }, path: 'kalendar', element: <ManageCalendarTab /> },
            { handle: { title: 'Nova tura' }, path: 'ture/nova', element: <ManageTourCreate /> },
            { handle: { title: 'Tura' }, path: 'ture/:tourId', element: <ManageTourDetail /> },
            { handle: { title: 'Uređivanje ture' }, path: 'ture/:tourId/uredi', element: <ManageTourEdit /> },
            { handle: { title: 'Podijeli turu' }, path: 'ture/:tourId/podijeli', element: <ManageTourShare /> },
            { handle: { title: 'Vodiči' }, path: 'vodici', element: <ManageGuidesTab /> },
            { handle: { title: 'Članovi' }, path: 'clanovi', element: <ManageMembersTab /> },
            { handle: { title: 'Profil društva' }, path: 'profil', element: <ManageProfileTab /> },
          ],
        },
        {
          path: 'sistem',
          handle: { title: 'Sistem' },
          element: <RequireRole role="systemAdmin"><SystemLayout /></RequireRole>,
          children: [
            { index: true, element: <SystemDashboardTab /> },
            { handle: { title: 'Društva' }, path: 'drustva', element: <SystemClubsTab /> },
            { handle: { title: 'Korisnici' }, path: 'korisnici', element: <SystemUsersTab /> },
            { handle: { title: 'Vodiči' }, path: 'vodici', element: <SystemOrganizersTab /> },
            { handle: { title: 'Recenzije' }, path: 'recenzije', element: <SystemReviewsTab /> },
            { handle: { title: 'Evidencija' }, path: 'evidencija', element: <SystemAuditTab /> },
          ],
        },
        { handle: { title: 'Zabranjeno' }, path: 'zabranjeno', element: <ForbiddenPage /> },
        { handle: { title: 'Privatnost' }, path: 'privatnost', element: <PrivacyPage /> },
        // bez RequireAuth: radi i bez signala (sesija se tada ne može provjeriti); podaci su u kešu uređaja
        { handle: { title: 'Prevoz' }, path: 'prevoz/:tourId', element: <RequireAuth><RidesPage /></RequireAuth> },
        { handle: { title: 'Na terenu' }, path: 'teren', element: <FieldListPage /> },
        { handle: { title: 'Na terenu' }, path: 'teren/:id', element: <FieldTourPage /> },
        { handle: { title: 'Stranica nije pronađena' }, path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
);
