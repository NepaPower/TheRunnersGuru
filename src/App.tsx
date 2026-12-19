import { Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './state/AppContext';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAuth } from './components/layout/RequireAuth';
import { RequirePlan } from './components/layout/RequirePlan';
import { Landing } from './routes/Landing';
import { SignUp } from './routes/SignUp';
import { SignIn } from './routes/SignIn';
import { ForgotPassword } from './routes/ForgotPassword';
import { ResetPassword } from './routes/ResetPassword';
import { Privacy } from './routes/Privacy';
import { Terms } from './routes/Terms';
import { WhatsNew } from './routes/WhatsNew';
import { Onboarding } from './routes/Onboarding';
import { Dashboard } from './routes/Dashboard';
import { TrainingPlan } from './routes/TrainingPlan';
import { CrewPlan } from './routes/CrewPlan';
import { Races } from './routes/Races';
import { AddRace } from './routes/AddRace';
import { EditRace } from './routes/EditRace';
import { SharedPlans } from './routes/SharedPlans';
import { LogRun } from './routes/LogRun';
import { Partners } from './routes/Partners';
import { Run } from './routes/Run';
import { Chat } from './routes/Chat';
import { Profile } from './routes/Profile';
import { RouteLibrary } from './routes/RouteLibrary';
import { Support } from './routes/Support';
import { Fueling } from './routes/Fueling';
import { FUELING_ENABLED } from './data/constants';
import { UpdatePrompt } from './components/UpdatePrompt';
import { OfflineBanner } from './components/OfflineBanner';

export default function App() {
  return (
    <AppProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/whats-new" element={<WhatsNew />} />

        <Route element={<RequireAuth />}>
          <Route path="/onboarding" element={<Onboarding />} />

          {/* AppLayout (nav + page shell) wraps both the shared-plan
              screens below AND the RequirePlan-gated ones nested inside
              it — shared/crew-only routes stay outside RequirePlan so a
              user with no race of their own (invited to crew only) isn't
              forced into onboarding just to see nav or a shared plan. */}
          <Route element={<AppLayout />}>
            <Route path="/shared-plans" element={<SharedPlans />} />
            <Route path="/crew-plan/shared/:planId" element={<CrewPlan />} />
            {/* Profile is account-level (name, address, Garmin, sign out) —
                nothing on it needs a race, so it stays reachable for a
                crew-only user the same as Shared Plans does. */}
            <Route path="/profile" element={<Profile />} />
            {/* Route Library ("Local Trails, Global Guru.") — standalone GPX
                sharing, unrelated to any race, so it only needs sign-in. */}
            <Route path="/route-library" element={<RouteLibrary />} />
            <Route path="/support" element={<Support />} />
            <Route path="/fueling" element={FUELING_ENABLED ? <Fueling /> : <Navigate to="/home" replace />} />

            <Route element={<RequirePlan />}>
              <Route path="/home" element={<Dashboard />} />
              <Route path="/races" element={<Races />} />
              <Route path="/races/add" element={<AddRace />} />
              <Route path="/races/:planId/edit" element={<EditRace />} />
              <Route path="/training-plan" element={<TrainingPlan />} />
              <Route path="/crew-plan" element={<CrewPlan />} />
              <Route path="/crew-plan/:planId" element={<CrewPlan />} />
              <Route path="/log-run" element={<LogRun />} />
              <Route path="/partners" element={<Partners />} />
              <Route path="/run" element={<Run />} />
              <Route path="/chat" element={<Chat />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <OfflineBanner />
      <UpdatePrompt />
    </AppProvider>
  );
}
