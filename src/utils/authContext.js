import { createContext, useState, useEffect } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "./firebase";
import { ADMIN_EMAILS } from "./config";
import { shouldUseFirebaseEmulators } from "./firebaseEnv";

// Create the context
export const AuthContext = createContext();

// Emulator-only credentials are loaded lazily so they are split out of the main
// production bundle and only fetched when emulator mode is enabled.
const loadEmulatorAdmin = () => import("./emulatorAdmin.json").then((module) => module.default || module);

// Context provider component
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    const updateAuth = (firebaseUser) => {
      if (!mounted) return;
      setUser(firebaseUser);
      setIsAdmin(Boolean(firebaseUser && firebaseUser.emailVerified && ADMIN_EMAILS.includes(firebaseUser.email)));
    };
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        updateAuth(firebaseUser);
        if (!shouldUseFirebaseEmulators) setAuthReady(true);
      },
      (error) => {
        console.error("Firebase authentication state failed:", error);
        updateAuth(null);
        if (mounted) setAuthReady(true);
      },
    );

    if (shouldUseFirebaseEmulators) {
      loadEmulatorAdmin()
        .then((emulatorAdmin) => signInWithEmailAndPassword(auth, emulatorAdmin.email, emulatorAdmin.password))
        .then(({ user: firebaseUser }) => updateAuth(firebaseUser))
        .catch((error) => console.error("Emulator admin sign-in failed. Seed the emulators first:", error))
        .finally(() => {
          if (mounted) setAuthReady(true);
        });
    }

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isAdmin, authReady, isEmulatorMode: shouldUseFirebaseEmulators }}
    >
      {children}
    </AuthContext.Provider>
  );
};
