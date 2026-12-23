// Built-in city list. Coordinates in decimal degrees (WGS84), elevation in meters.
// Israeli candle-lighting customs: Jerusalem 40 min, Haifa/Krayot 30 min, most others 20 min (hebcal convention:
// Jerusalem 40, Haifa 30, Tel Aviv / others 20 in Israel; 18 in the diaspora). The user can override.
export interface Place {
  id: string;
  name: string;      // Hebrew display name
  en: string;        // English name (for search)
  lat: number;
  lon: number;
  elevation: number;
  tz: string;        // IANA time-zone
  il: boolean;       // Eretz Israel customs (no Yom Tov Sheni)
  candleMins?: number;
}

const IL = 'Asia/Jerusalem';
function il(id: string, name: string, en: string, lat: number, lon: number, elevation: number, candleMins = 20): Place {
  return { id, name, en, lat, lon, elevation, tz: IL, il: true, candleMins };
}
function w(id: string, name: string, en: string, lat: number, lon: number, elevation: number, tz: string): Place {
  return { id, name, en, lat, lon, elevation, tz, il: false, candleMins: 18 };
}

export const CITIES: Place[] = [
  il('jerusalem', 'ירושלים', 'Jerusalem', 31.7690, 35.2163, 786, 40),
  il('tel-aviv', 'תל אביב-יפו', 'Tel Aviv', 32.0809, 34.7806, 15),
  il('haifa', 'חיפה', 'Haifa', 32.8184, 34.9885, 40, 30),
  il('beer-sheva', 'באר שבע', 'Beer Sheva', 31.2518, 34.7913, 285),
  il('ashdod', 'אשדוד', 'Ashdod', 31.7921, 34.6497, 27),
  il('ashkelon', 'אשקלון', 'Ashkelon', 31.6688, 34.5743, 50),
  il('kiryat-malachi', 'קריית מלאכי', 'Kiryat Malachi', 31.7310, 34.7440, 70),
  il('kiryat-gat', 'קריית גת', 'Kiryat Gat', 31.6100, 34.7642, 130),
  il('sderot', 'שדרות', 'Sderot', 31.5250, 34.5969, 90),
  il('netivot', 'נתיבות', 'Netivot', 31.4231, 34.5886, 140),
  il('ofakim', 'אופקים', 'Ofakim', 31.3141, 34.6203, 160),
  il('dimona', 'דימונה', 'Dimona', 31.0700, 35.0333, 550),
  il('arad', 'ערד', 'Arad', 31.2589, 35.2128, 570),
  il('eilat', 'אילת', 'Eilat', 29.5581, 34.9482, 63),
  il('yeruham', 'ירוחם', 'Yeruham', 30.9878, 34.9294, 500),
  il('mitzpe-ramon', 'מצפה רמון', 'Mitzpe Ramon', 30.6100, 34.8014, 860),
  il('rehovot', 'רחובות', 'Rehovot', 31.8947, 34.8093, 76),
  il('rishon', 'ראשון לציון', 'Rishon LeZion', 31.9730, 34.7925, 50),
  il('ness-ziona', 'נס ציונה', 'Ness Ziona', 31.9293, 34.7987, 40),
  il('yavne', 'יבנה', 'Yavne', 31.8781, 34.7394, 25),
  il('gedera', 'גדרה', 'Gedera', 31.8140, 34.7790, 70),
  il('ramla', 'רמלה', 'Ramla', 31.9293, 34.8666, 100),
  il('lod', 'לוד', 'Lod', 31.9516, 34.8953, 60),
  il('modiin', 'מודיעין-מכבים-רעות', "Modi'in", 31.8980, 35.0104, 280),
  il('modiin-illit', 'מודיעין עילית', "Modi'in Illit", 31.9330, 35.0410, 320),
  il('beit-shemesh', 'בית שמש', 'Beit Shemesh', 31.7470, 34.9881, 300),
  il('maale-adumim', 'מעלה אדומים', "Ma'ale Adumim", 31.7770, 35.2980, 500, 40),
  il('beitar-illit', 'ביתר עילית', 'Beitar Illit', 31.6969, 35.1153, 750, 40),
  il('efrat', 'אפרת', 'Efrat', 31.6530, 35.1500, 900),
  il('kiryat-arba', 'קריית ארבע', 'Kiryat Arba', 31.5330, 35.1180, 930),
  il('ariel', 'אריאל', 'Ariel', 32.1060, 35.1840, 600),
  il('petah-tikva', 'פתח תקווה', 'Petah Tikva', 32.0871, 34.8875, 54),
  il('bnei-brak', 'בני ברק', 'Bnei Brak', 32.0807, 34.8338, 30),
  il('ramat-gan', 'רמת גן', 'Ramat Gan', 32.0684, 34.8248, 50),
  il('givatayim', 'גבעתיים', 'Givatayim', 32.0722, 34.8125, 60),
  il('holon', 'חולון', 'Holon', 32.0158, 34.7874, 35),
  il('bat-yam', 'בת ים', 'Bat Yam', 32.0132, 34.7480, 20),
  il('herzliya', 'הרצליה', 'Herzliya', 32.1663, 34.8436, 30),
  il('raanana', 'רעננה', "Ra'anana", 32.1848, 34.8713, 50),
  il('kfar-saba', 'כפר סבא', 'Kfar Saba', 32.1750, 34.9070, 50),
  il('hod-hasharon', 'הוד השרון', 'Hod HaSharon', 32.1500, 34.8920, 40),
  il('rosh-haayin', 'ראש העין', 'Rosh HaAyin', 32.0956, 34.9566, 70),
  il('elad', 'אלעד', 'Elad', 32.0520, 34.9510, 150),
  il('netanya', 'נתניה', 'Netanya', 32.3215, 34.8532, 30),
  il('hadera', 'חדרה', 'Hadera', 32.4340, 34.9196, 20),
  il('zichron', 'זכרון יעקב', "Zichron Ya'akov", 32.5700, 34.9530, 170),
  il('harish', 'חריש', 'Harish', 32.4610, 35.0440, 120),
  il('afula', 'עפולה', 'Afula', 32.6078, 35.2897, 60),
  il('nazareth-illit', 'נוף הגליל', 'Nof HaGalil', 32.7056, 35.3200, 450),
  il('migdal-haemek', 'מגדל העמק', "Migdal HaEmek", 32.6750, 35.2400, 230),
  il('yokneam', 'יקנעם עילית', "Yokneam Illit", 32.6590, 35.1080, 170),
  il('nesher', 'נשר', 'Nesher', 32.7660, 35.0440, 100, 30),
  il('kiryat-ata', 'קריית אתא', 'Kiryat Ata', 32.8090, 35.1060, 50, 30),
  il('kiryat-bialik', 'קריית ביאליק', 'Kiryat Bialik', 32.8300, 35.0870, 20, 30),
  il('kiryat-motzkin', 'קריית מוצקין', 'Kiryat Motzkin', 32.8370, 35.0770, 10, 30),
  il('kiryat-yam', 'קריית ים', 'Kiryat Yam', 32.8490, 35.0690, 10, 30),
  il('akko', 'עכו', 'Akko', 32.9281, 35.0818, 10),
  il('nahariya', 'נהריה', 'Nahariya', 33.0058, 35.0941, 20),
  il('karmiel', 'כרמיאל', 'Karmiel', 32.9190, 35.2950, 260),
  il('maalot', 'מעלות-תרשיחא', "Ma'alot-Tarshiha", 33.0167, 35.2708, 580),
  il('tzfat', 'צפת', 'Safed', 32.9646, 35.4960, 850),
  il('tiberias', 'טבריה', 'Tiberias', 32.7922, 35.5312, 0),
  il('kiryat-shmona', 'קריית שמונה', 'Kiryat Shmona', 33.2073, 35.5720, 150),
  il('katzrin', 'קצרין', 'Katzrin', 32.9920, 35.6920, 340),
  il('beit-shean', 'בית שאן', "Beit She'an", 32.4970, 35.4960, -120),
  il('ein-gedi', 'עין גדי', 'Ein Gedi', 31.4500, 35.3833, -360),
  // Diaspora
  w('new-york', 'ניו יורק', 'New York', 40.7143, -74.0060, 57, 'America/New_York'),
  w('brooklyn', 'ברוקלין', 'Brooklyn', 40.6501, -73.9496, 20, 'America/New_York'),
  w('lakewood', 'לייקווד', 'Lakewood NJ', 40.0979, -74.2176, 20, 'America/New_York'),
  w('monsey', 'מונסי', 'Monsey', 41.1112, -74.0685, 140, 'America/New_York'),
  w('boston', 'בוסטון', 'Boston', 42.3584, -71.0598, 14, 'America/New_York'),
  w('baltimore', 'בולטימור', 'Baltimore', 39.2904, -76.6122, 10, 'America/New_York'),
  w('washington', 'וושינגטון', 'Washington DC', 38.8951, -77.0364, 20, 'America/New_York'),
  w('philadelphia', 'פילדלפיה', 'Philadelphia', 39.9524, -75.1636, 12, 'America/New_York'),
  w('miami', 'מיאמי', 'Miami', 25.7743, -80.1937, 2, 'America/New_York'),
  w('chicago', 'שיקגו', 'Chicago', 41.8500, -87.6500, 180, 'America/Chicago'),
  w('los-angeles', 'לוס אנג׳לס', 'Los Angeles', 34.0522, -118.2437, 96, 'America/Los_Angeles'),
  w('toronto', 'טורונטו', 'Toronto', 43.7001, -79.4163, 175, 'America/Toronto'),
  w('montreal', 'מונטריאול', 'Montreal', 45.5088, -73.5878, 216, 'America/Toronto'),
  w('mexico-city', 'מקסיקו סיטי', 'Mexico City', 19.4285, -99.1277, 2240, 'America/Mexico_City'),
  w('buenos-aires', 'בואנוס איירס', 'Buenos Aires', -34.6132, -58.3772, 31, 'America/Argentina/Buenos_Aires'),
  w('sao-paulo', 'סאו פאולו', 'Sao Paulo', -23.5475, -46.6361, 760, 'America/Sao_Paulo'),
  w('london', 'לונדון', 'London', 51.5085, -0.1257, 25, 'Europe/London'),
  w('manchester', 'מנצ׳סטר', 'Manchester', 53.4809, -2.2374, 40, 'Europe/London'),
  w('gateshead', 'גייטסהד', 'Gateshead', 54.9628, -1.6019, 50, 'Europe/London'),
  w('paris', 'פריז', 'Paris', 48.8534, 2.3488, 42, 'Europe/Paris'),
  w('marseille', 'מרסיי', 'Marseille', 43.2965, 5.3698, 30, 'Europe/Paris'),
  w('antwerp', 'אנטוורפן', 'Antwerp', 51.2194, 4.4025, 10, 'Europe/Brussels'),
  w('amsterdam', 'אמסטרדם', 'Amsterdam', 52.3740, 4.8897, 0, 'Europe/Amsterdam'),
  w('berlin', 'ברלין', 'Berlin', 52.5244, 13.4105, 43, 'Europe/Berlin'),
  w('zurich', 'ציריך', 'Zurich', 47.3667, 8.5500, 410, 'Europe/Zurich'),
  w('rome', 'רומא', 'Rome', 41.8919, 12.5113, 20, 'Europe/Rome'),
  w('vienna', 'וינה', 'Vienna', 48.2085, 16.3721, 171, 'Europe/Vienna'),
  w('budapest', 'בודפשט', 'Budapest', 47.4980, 19.0399, 100, 'Europe/Budapest'),
  w('prague', 'פראג', 'Prague', 50.0880, 14.4208, 200, 'Europe/Prague'),
  w('kyiv', 'קייב', 'Kyiv', 50.4547, 30.5238, 180, 'Europe/Kyiv'),
  w('moscow', 'מוסקבה', 'Moscow', 55.7522, 37.6156, 144, 'Europe/Moscow'),
  w('athens', 'אתונה', 'Athens', 37.9795, 23.7162, 70, 'Europe/Athens'),
  w('istanbul', 'איסטנבול', 'Istanbul', 41.0138, 28.9497, 40, 'Europe/Istanbul'),
  w('dubai', 'דובאי', 'Dubai', 25.0772, 55.3093, 10, 'Asia/Dubai'),
  w('mumbai', 'מומבאי', 'Mumbai', 19.0728, 72.8826, 10, 'Asia/Kolkata'),
  w('bangkok', 'בנגקוק', 'Bangkok', 13.7540, 100.5014, 10, 'Asia/Bangkok'),
  w('hong-kong', 'הונג קונג', 'Hong Kong', 22.2783, 114.1747, 30, 'Asia/Hong_Kong'),
  w('tokyo', 'טוקיו', 'Tokyo', 35.6895, 139.6917, 40, 'Asia/Tokyo'),
  w('johannesburg', 'יוהנסבורג', 'Johannesburg', -26.2023, 28.0436, 1767, 'Africa/Johannesburg'),
  w('cape-town', 'קייפטאון', 'Cape Town', -33.9258, 18.4232, 10, 'Africa/Johannesburg'),
  w('melbourne', 'מלבורן', 'Melbourne', -37.8140, 144.9633, 25, 'Australia/Melbourne'),
  w('sydney', 'סידני', 'Sydney', -33.8679, 151.2073, 58, 'Australia/Sydney'),
  w('perth', 'פרת׳', 'Perth', -31.9522, 115.8614, 20, 'Australia/Perth'),
  w('reykjavik', 'רייקיאוויק', 'Reykjavik', 64.1355, -21.8954, 20, 'Atlantic/Reykjavik'),
  w('tromso', 'טרומסו', 'Tromso', 69.6492, 18.9553, 10, 'Europe/Oslo'),
];

export function findCity(id: string): Place | undefined {
  return CITIES.find(c => c.id === id);
}

/** Default candle lighting minutes for a custom (non-listed) location. */
export function defaultCandleMins(il: boolean) { return il ? 20 : 18; }
