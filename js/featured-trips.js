// ============================================
// FEATURED TRIPS CONFIGURATION
// ============================================
// 
// Publish featured trip IDs together after uploading their photos.
// Keep the lookup function unchanged for Quick Publish.
// 
// Edit using Trip Manager → ⭐ Featured Trips
// Last updated: 2026-08-10 16:18
// ============================================

const featuredTripIds = [
    "kannur-theyyam",
    "srisailam-yaganti-belum-caves",
    "new-year-cruise-party",
    "varkala-kochi-christmas",
    "rameshwaram-dhanushkodi",
    "badami-rock-climbing",
];

// Function to get featured trips data
function getFeaturedTrips() {
    return featuredTripIds.map(id => {
        const trip = tripsData[id];
        if (trip) {
            return { id, ...trip };
        }
        return null;
    }).filter(t => t !== null);
}
