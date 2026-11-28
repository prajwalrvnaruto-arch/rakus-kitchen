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
  // Kitchen geo-coordinates for Porter/Borzo pickup point.
  // TODO: Confirm exact coordinates with the kitchen.
  lat: 12.8892,
  lng: 77.5985,
  kitchenAddress: "Jambusavari Dinne, JP Nagar 8th Phase, Bengaluru, Karnataka 560078",
  // Food Safety and Standards Authority of India (FSSAI)
  fssaiNumber: "21224179000000",
  // GST registration details (TODO: Replace with actual GSTIN from client)
  gstNumber: "29XXXXXXXXXXXXX", // Karnataka GSTIN format
  panNumber: "XXXXX0000X", // TODO: Replace with actual PAN
  // DPDP Act 2023 & DPDP Rules 2025: Designated Grievance Officer
  grievanceOfficer: {
    name: "Rakesh K.",
    designation: "Data Protection & Grievance Officer",
    email: "grievance@rakuskitchen.in",
    backupEmail: "rakuskitchenblr@gmail.com",
    phone: "+91 96068 88096",
    address: "Jambusavari Dinne, JP Nagar 8th Phase, Bengaluru, Karnataka 560078",
    slaDays: 15,
  },
} as const;
