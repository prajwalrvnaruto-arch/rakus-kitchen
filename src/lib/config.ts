// Business configuration — single place to tune how Raku's Kitchen presents itself.

export const BUSINESS = {
  name: "Raku's Kitchen",
  tagline: "Pure Taste of Nati Style",
  siteUrl: "https://rakuskitchen.com",
  instagram: "rakus.kitchen",
  instagramUrl: "https://instagram.com/rakus.kitchen",
  phoneDisplay: "+91 96068 88096",
  phone: "9606888096",
  phoneIntl: "919606888096", // for wa.me links
  address: "Jambusavari Dinne, JP Nagar 8th Phase, Bangalore",
  delivery: "Delivery across Bangalore",
  readyLunch: "12:30 PM",
  readyDinner: "7:30 PM",
  // Kitchen geo-coordinates for public map links / display.
  lat: 12.8892,
  lng: 77.5985,
  kitchenAddress: "Jambusavari Dinne, JP Nagar 8th Phase, Bengaluru, Karnataka 560078",
  // Food Safety and Standards Authority of India (FSSAI)
  fssaiNumber: "21226010005994",
  // GST registration details
  gstNumber: "29ARBPY7334D1ZI", // Karnataka GSTIN
  panNumber: "ARBPY7334D",
  // DPDP Act 2023 & DPDP Rules 2025: Designated Grievance Officer
  grievanceOfficer: {
    name: "Rakesh K.",
    designation: "Data Protection & Grievance Officer",
    email: "grievance@rakuskitchen.com",
    backupEmail: "rakuskitchenblr@gmail.com",
    phone: "+91 96068 88096",
    address: "Jambusavari Dinne, JP Nagar 8th Phase, Bengaluru, Karnataka 560078",
    slaDays: 15,
  },
} as const;

/**
 * Internal cloud-kitchen dispatch pickup location used ONLY for courier
 * booking/fare estimation (Borzo, Porter) and delivery radius checks.
 * Never display this address on public customer-facing pages.
 */
export const DELIVERY_PICKUP = {
  lat: 12.859134,
  lng: 77.579025,
  address: "2147, 2nd Cross Rd, Phase 2, Royal County, 1st Phase, Gottigere, Bengaluru, Karnataka 560083",
} as const;
