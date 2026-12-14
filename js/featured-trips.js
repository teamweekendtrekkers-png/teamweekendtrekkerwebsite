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
    "trip_1792519339566",
    "scuba-day-trip",
    "gokarna-new-year-party",
    "varkala-kochi-christmas",
    "rameshwaram-dhanushkodi",
    "trip_1793817467369",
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
