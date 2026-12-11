import "server-only";

import { adminDb } from "@/server/firebase/admin";
import { requireAuth } from "@/server/auth/requireAuth";

export async function getUserBuilds(limit = 20) {
  const user = await requireAuth();

  const snapshot = await adminDb
    .collection("builds")
    .where("userId", "==", user.uid)
    .orderBy("updatedAt", "desc")
    .limit(Math.max(1, Math.min(limit, 100)))
    .get();

  return snapshot.docs.map((doc) => {
    const data = doc.data();

    return {
      id: doc.id,
      name: data.name || "Untitled build",

      totalPrice:
        typeof data.totalPrice === "number"
          ? data.totalPrice
          : null,

      updatedAt:
        data.updatedAt?.toDate?.().toISOString() || null,
    };
  });
}

export async function getUserBuildCount() {
  const user = await requireAuth();

  const result = await adminDb
    .collection("builds")
    .where("userId", "==", user.uid)
    .count()
    .get();

  return result.data().count;
}
