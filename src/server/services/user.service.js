import { requireAuth } from "@/server/auth/requireAuth";
import "server-only";


import { adminAuth, adminDb } from "@/server/firebase/admin";
import { FieldValue } from "firebase-admin/firestore";

export async function ensureUserProfile(user) {
  const userRef = adminDb
    .collection("users")
    .doc(user.uid);

  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(userRef);

    // Preserve existing user data.
    if (snapshot.exists) {
      return {
        created: false,
      };
    }

    // Create profile only when it does not exist.
    transaction.create(userRef, {
      uid: user.uid,
      name: user.name || "",
      email: user.email || "",
      photoURL: user.picture || null,

      role: "user",
      plan: "free",
      subscriptionStatus: "active",

      buildCount: 0,
      aiLimit: 5,
      aiUsage: 0,

      reportUsageMonth: new Date()
        .toISOString()
        .slice(0, 7),

      razorpaySubscriptionId: null,

      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      created: true,
    };
  });
}

export async function getUserProfile() {
  const user = await requireAuth();

  const snapshot = await adminDb
    .collection("users")
    .doc(user.uid)
    .get();

  const data = snapshot.data() || {};

  return {
    uid: user.uid,

    name:
      data.displayName ||
      data.name ||
      user.name ||
      "User",

    email: user.email || "",

    photoURL: user.picture || null,
  };
}

export async function updateUserProfile(displayName) {
  const user = await requireAuth();

  if (typeof displayName !== "string") {
    throw new Error("Invalid display name.");
  }

  const name = displayName.trim();

  if (
    !name ||
    name.length > 80 ||
    /[\u0000-\u001F\u007F]/.test(name)
  ) {
    throw new Error("Invalid display name.");
  }

  const userRef = adminDb
    .collection("users")
    .doc(user.uid);

  const userDoc = await userRef.get();

  if (!userDoc.exists) {
    throw new Error("User profile not found.");
  }

  await adminAuth.updateUser(user.uid, {
    displayName: name,
  });

  await userRef.update({
    name: name,
    displayName: name,
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    name: name,
  };
}
