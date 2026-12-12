import { createElement, useEffect, useState } from 'react';
import RoutePageFallback from '@/components/RoutePageFallback';
import __Layout from './Layout.jsx';
import Home from './pages/Home.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Login from './pages/Login.jsx';
import TicketVerify from './pages/TicketVerify.jsx';
import PaymentSuccess from './pages/PaymentSuccess.jsx';
import TicketSuccess from './pages/TicketSuccess.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Register from './pages/Register.jsx';
import UserAgreement from './pages/UserAgreement.jsx';
import TermsOfService from './pages/TermsOfService.jsx';
import PrivacyPolicy from './pages/PrivacyPolicy.jsx';
import CookiePolicy from './pages/CookiePolicy.jsx';
import AgeVerificationDeclaration from './pages/AgeVerificationDeclaration.jsx';
import { isStaleChunkLoadError, scheduleChunkReloadOnce } from './lib/chunkLoadRecovery';

const modules = import.meta.glob('./pages/*.jsx');

/**
 * Auth, payment deep-links, and signup legal docs are eager so guests never
 * sit on a blank spinner while a lazy chunk loads (incognito / cold cache).
 */
const EAGER_PAGES = new Set([
  'Home',
  'Onboarding',
  'Login',
  'Register',
  'TicketVerify',
  'PaymentSuccess',
  'TicketSuccess',
  'ForgotPassword',
  'ResetPassword',
  'UserAgreement',
  'TermsOfService',
  'PrivacyPolicy',
  'CookiePolicy',
  'AgeVerificationDeclaration',
]);

/** Warm Vite chunk for a route name (e.g. "Profile") before navigation. Safe to call repeatedly. */
export function prefetchPage(pageName) {
  if (!pageName || typeof pageName !== 'string') return Promise.resolve();
  if (EAGER_PAGES.has(pageName)) return Promise.resolve();
  const key = `./pages/${pageName}.jsx`;
  const loader = modules[key];
  if (typeof loader !== 'function') return Promise.resolve();
  return loader().catch(() => {});
}

function loadChunk(loader) {
  // Chrome never settles import() when it starts in a microtask (Vite's
  // preload helper, or Promise.resolve().then(loader)). Call the loader in
  // this turn so a direct open or refresh can finish loading the page.
  let pending;
  try {
    pending = loader();
  } catch (err) {
    pending = Promise.reject(err);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('Loading chunk timed out');
      err.name = 'ChunkLoadError';
      reject(err);
    }, 8000);
    Promise.resolve(pending).then(
      (mod) => {
        clearTimeout(timer);
        resolve(mod);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function lazyPage(loader) {
  // React.lazy never paints the page in Chrome after this import resolves.
  // Holding the component in state does.
  return function LazyRoute(props) {
    const [Comp, setComp] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
      let live = true;
      loadChunk(loader).then(
        (mod) => {
          if (live) setComp(() => mod.default);
        },
        (err) => {
          if (!live) return;
          if (isStaleChunkLoadError(err)) scheduleChunkReloadOnce();
          setError(err);
        },
      );
      return () => {
        live = false;
      };
    }, []);
    if (error) throw error;
    if (!Comp) return createElement(RoutePageFallback);
    return createElement(Comp, props);
  };
}

const EAGER_IMPORTS = {
  Home,
  Onboarding,
  Login,
  Register,
  TicketVerify,
  PaymentSuccess,
  TicketSuccess,
  ForgotPassword,
  ResetPassword,
  UserAgreement,
  TermsOfService,
  PrivacyPolicy,
  CookiePolicy,
  AgeVerificationDeclaration,
};

export const PAGES = Object.fromEntries(
  Object.entries(modules).map(([path, loader]) => {
    const m = path.match(/\.\/pages\/(.+)\.jsx$/);
    const name = m ? m[1] : null;
    if (!name) return null;
    if (EAGER_IMPORTS[name]) return [name, EAGER_IMPORTS[name]];
    return [name, lazyPage(loader)];
  }).filter(Boolean)
);

export const pagesConfig = {
  mainPage: 'Home',
  Pages: PAGES,
  Layout: __Layout,
};
