const UP_AND_MAJOR_PREFIX_MAP = {
  "110": { district: "Central Delhi", state: "Delhi" },
  "201": { district: "Ghaziabad / Gautam Buddha Nagar", state: "Uttar Pradesh" },
  "202": { district: "Aligarh", state: "Uttar Pradesh" },
  "203": { district: "Bulandshahr", state: "Uttar Pradesh" },
  "204": { district: "Hathras", state: "Uttar Pradesh" },
  "205": { district: "Mainpuri", state: "Uttar Pradesh" },
  "206": { district: "Etawah", state: "Uttar Pradesh" },
  "207": { district: "Etah", state: "Uttar Pradesh" },
  "208": { district: "Kanpur Nagar", state: "Uttar Pradesh" },
  "209": { district: "Kanpur Dehat / Unnao", state: "Uttar Pradesh" },
  "210": { district: "Banda", state: "Uttar Pradesh" },
  "211": { district: "Prayagraj", state: "Uttar Pradesh" },
  "212": { district: "Fatehpur / Kaushambi", state: "Uttar Pradesh" },
  "221": { district: "Varanasi", state: "Uttar Pradesh" },
  "222": { district: "Jaunpur", state: "Uttar Pradesh" },
  "223": { district: "Azamgarh", state: "Uttar Pradesh" },
  "224": { district: "Ayodhya", state: "Uttar Pradesh" },
  "225": { district: "Barabanki", state: "Uttar Pradesh" },
  "226": { district: "Lucknow", state: "Uttar Pradesh" },
  "227": { district: "Amethi / Rae Bareli", state: "Uttar Pradesh" },
  "228": { district: "Sultanpur", state: "Uttar Pradesh" },
  "229": { district: "Rae Bareli", state: "Uttar Pradesh" },
  "230": { district: "Pratapgarh", state: "Uttar Pradesh" },
  "231": { district: "Mirzapur", state: "Uttar Pradesh" },
  "232": { district: "Chandauli", state: "Uttar Pradesh" },
  "233": { district: "Ghazipur", state: "Uttar Pradesh" },
  "241": { district: "Hardoi", state: "Uttar Pradesh" },
  "242": { district: "Shahjahanpur", state: "Uttar Pradesh" },
  "243": { district: "Bareilly", state: "Uttar Pradesh" },
  "244": { district: "Moradabad", state: "Uttar Pradesh" },
  "245": { district: "Hapur", state: "Uttar Pradesh" },
  "246": { district: "Bijnor", state: "Uttar Pradesh" },
  "247": { district: "Saharanpur", state: "Uttar Pradesh" },
  "250": { district: "Meerut", state: "Uttar Pradesh" },
  "251": { district: "Muzaffarnagar", state: "Uttar Pradesh" },
  "261": { district: "Sitapur", state: "Uttar Pradesh" },
  "262": { district: "Lakhimpur Kheri / Pilibhit", state: "Uttar Pradesh" },
  "271": { district: "Gonda / Bahraich", state: "Uttar Pradesh" },
  "272": { district: "Basti / Siddharthnagar", state: "Uttar Pradesh" },
  "273": { district: "Gorakhpur", state: "Uttar Pradesh" },
  "274": { district: "Deoria / Kushinagar", state: "Uttar Pradesh" },
  "275": { district: "Mau", state: "Uttar Pradesh" },
  "276": { district: "Azamgarh", state: "Uttar Pradesh" },
  "277": { district: "Ballia", state: "Uttar Pradesh" },
  "281": { district: "Mathura", state: "Uttar Pradesh" },
  "282": { district: "Agra", state: "Uttar Pradesh" },
  "283": { district: "Firozabad", state: "Uttar Pradesh" },
  "284": { district: "Jhansi", state: "Uttar Pradesh" },
  "285": { district: "Jalaun", state: "Uttar Pradesh" },
};

export async function lookupIndianPincode(rawPin) {
  const pin = String(rawPin || "").replace(/\D/g, "").slice(0, 6);
  if (pin.length !== 6) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const entry = Array.isArray(json) ? json[0] : null;
      if (
        entry?.Status === "Success" &&
        Array.isArray(entry.PostOffice) &&
        entry.PostOffice.length > 0
      ) {
        const po = entry.PostOffice[0];
        return {
          pincode: pin,
          district: po.District || "",
          state: po.State || "",
          area: po.Name || "",
          source: "india-post",
        };
      }
      if (entry?.Status === "Error") {
        throw new Error(`Invalid PIN code "${pin}". Please check and retry.`);
      }
    }
  } catch (err) {
    if (err?.message?.startsWith("Invalid PIN code")) {
      throw err;
    }
    // Network/timeout fallback below
  }

  const prefix3 = pin.slice(0, 3);
  const fallback = UP_AND_MAJOR_PREFIX_MAP[prefix3];
  if (fallback) {
    return {
      pincode: pin,
      district: fallback.district,
      state: fallback.state,
      area: "",
      source: "prefix-fallback",
    };
  }

  return null;
}
