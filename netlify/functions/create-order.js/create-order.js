
import admin from "firebase-admin";

let db;

function getDb() {
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT
    );

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }

  if (!db) db = admin.firestore();
  return db;
}

export const handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Méthode non autorisée" })
    };
  }

  try {
    const token = (event.headers.authorization || "").replace(
      /^Bearer\s+/i, ""
    );

    if (!token) throw new Error("Connexion requise");

    const decoded = await admin.auth().verifyIdToken(token);
    const data = JSON.parse(event.body || "{}");
    const items = data.items;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Panier vide ou invalide");
    }

    const db = getDb();
    let total = 0;
    const verifiedItems = [];

    for (const item of items) {
      const productId = String(item.productId || "");
      const quantity = Number(item.quantity);

      if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
        throw new Error("Article ou quantité invalide");
      }

      const productDoc = await db.collection("produits")
        .doc(productId).get();

      if (!productDoc.exists) throw new Error("Produit introuvable");

      const product = productDoc.data();
      const price = Number(product.prix);

      if (!Number.isFinite(price) || price <= 0) {
        throw new Error("Prix du produit invalide");
      }

      const lineTotal = price * quantity;
      total += lineTotal;

      verifiedItems.push({
        productId,
        name: String(product.nom || ""),
        unitPrice: price,
        quantity,
        lineTotal
      });
    }

    const order = {
      userId: decoded.uid,
      customerEmail: decoded.email || "",
      customerName: String(data.customerName || ""),
      phone: String(data.phone || ""),
      city: String(data.city || ""),
      address: String(data.address || ""),
      payment: String(data.payment || ""),
      items: verifiedItems,
      total,
      status: "Reçue – en attente de confirmation",
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    };

    const result = await db.collection("commandes").add(order);

    return {
      statusCode: 201,
      headers,
      body: JSON.stringify({
        success: true,
        orderId: result.id,
        total
      })
    };

  } catch (error) {
    console.error("Erreur commande :", error);

    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        error: error.message || "Impossible de créer la commande"
      })
    };
  }
};
