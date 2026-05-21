

const { db } = require("../config/Firebase");
const geofire = require('geofire-common');

// --- DISCOVERY: GET NEARBY PARKING ---
exports.getNearbyParkings = async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ success: false, message: "Latitude and longitude are required" });
    }

    const center = [parseFloat(lat), parseFloat(lng)];
    const radiusInM = 5000; // 5km

    // 1. Get the geohash bounds for the 5km radius
    const bounds = geofire.geohashQueryBounds(center, radiusInM);
    const promises = [];

    for (const b of bounds) {
      const q = db.collection("parkingAreas")
        .where("status", "==", "active") // Only show active spots
        .orderBy("geohash")
        .startAt(b[0])
        .endAt(b[1]);
      promises.push(q.get());
    }

    // 2. Execute all queries
    const snapshots = await Promise.all(promises);
    const nearbyParkings = [];
    const seenIds = new Set();

    snapshots.forEach(snap => {
      snap.forEach(doc => {
        const data = doc.data();

        // Prevent duplicates and skip soft-deleted spots
        if (seenIds.has(doc.id) || data.deleted === true) return;

        // 3. Precise distance calculation (Haversine)
        const distanceInKm = geofire.distanceBetween([data.latitude, data.longitude], center);
        const distanceInM = distanceInKm * 1000;

        if (distanceInM <= radiusInM) {
          seenIds.add(doc.id);
          nearbyParkings.push({
            ...data,
            id: doc.id,
            distance: Math.round(distanceInM) // clean number for frontend
          });
        }
      });
    });

    // 4. Sort by nearest first
    nearbyParkings.sort((a, b) => a.distance - b.distance);

    return res.status(200).json({ success: true, data: nearbyParkings });

  } catch (err) {
    console.error("Discovery Error:", err.message);
    return res.status(500).json({ 
      success: false, 
      message: "Failed to find nearby parking",
      error: err.message // Now properly inside the JSON response
    });
  }
};