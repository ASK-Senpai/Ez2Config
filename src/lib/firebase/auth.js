"use client";

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  setPersistence,
  inMemoryPersistence,
  signOut,
  sendPasswordResetEmail,
} from "firebase/auth";

import { auth, googleProvider } from "./client";

async function createServerSession(user) {
  const idToken = await user.getIdToken(true);

  const response = await fetch("/api/auth/session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify({ idToken }),
  });

  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      data.message || "Unable to create session."
    );
  }

  return data;
}

async function authenticate(action) {
  await setPersistence(auth, inMemoryPersistence);

  try {
    const user = await action();

    return await createServerSession(user);
  } finally {
    await signOut(auth);
  }
}

export async function loginWithEmail(email, password) {
  return authenticate(async () => {
    const credential =
      await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

    return credential.user;
  });
}

export async function registerWithEmail(
  name,
  email,
  password
) {
  return authenticate(async () => {
    const credential =
      await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

    await updateProfile(credential.user, {
      displayName: name,
    });

    return credential.user;
  });
}

export async function loginWithGoogle() {
  return authenticate(async () => {
    const credential = await signInWithPopup(
      auth,
      googleProvider
    );

    return credential.user;
  });
}

export async function logout() {
  await signOut(auth);

  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });

  if (!response.ok) {
    throw new Error("Unable to log out.");
  }
}

export async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    // Avoid revealing whether an account exists.
    if (error.code !== "auth/user-not-found") {
      throw error;
    }
  }
}