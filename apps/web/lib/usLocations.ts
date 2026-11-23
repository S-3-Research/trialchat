/**
 * US states (+ DC) and a short list of major cities per state, used to
 * populate the Trial Panel's location dropdowns. The city list is only a
 * suggestion list — the City field still accepts any free-text value.
 */
export const US_STATES: { code: string; name: string; cities: string[] }[] = [
  { code: "AL", name: "Alabama", cities: ["Birmingham", "Huntsville", "Mobile", "Montgomery", "Tuscaloosa"] },
  { code: "AK", name: "Alaska", cities: ["Anchorage", "Fairbanks", "Juneau"] },
  { code: "AZ", name: "Arizona", cities: ["Phoenix", "Tucson", "Mesa", "Scottsdale", "Chandler", "Flagstaff"] },
  { code: "AR", name: "Arkansas", cities: ["Little Rock", "Fayetteville", "Fort Smith", "Jonesboro"] },
  { code: "CA", name: "California", cities: ["Los Angeles", "San Diego", "San Francisco", "San Jose", "Sacramento", "Fresno", "Irvine", "Oakland", "Palo Alto", "La Jolla"] },
  { code: "CO", name: "Colorado", cities: ["Denver", "Aurora", "Colorado Springs", "Boulder", "Fort Collins"] },
  { code: "CT", name: "Connecticut", cities: ["Hartford", "New Haven", "Stamford", "Bridgeport", "Farmington"] },
  { code: "DE", name: "Delaware", cities: ["Wilmington", "Dover", "Newark"] },
  { code: "DC", name: "District of Columbia", cities: ["Washington"] },
  { code: "FL", name: "Florida", cities: ["Miami", "Tampa", "Orlando", "Jacksonville", "Gainesville", "Boca Raton", "Sarasota"] },
  { code: "GA", name: "Georgia", cities: ["Atlanta", "Augusta", "Savannah", "Macon", "Columbus"] },
  { code: "HI", name: "Hawaii", cities: ["Honolulu", "Hilo"] },
  { code: "ID", name: "Idaho", cities: ["Boise", "Idaho Falls", "Coeur d'Alene"] },
  { code: "IL", name: "Illinois", cities: ["Chicago", "Springfield", "Peoria", "Evanston", "Rockford"] },
  { code: "IN", name: "Indiana", cities: ["Indianapolis", "Fort Wayne", "Evansville", "South Bend", "Bloomington"] },
  { code: "IA", name: "Iowa", cities: ["Des Moines", "Iowa City", "Cedar Rapids", "Davenport"] },
  { code: "KS", name: "Kansas", cities: ["Wichita", "Kansas City", "Overland Park", "Topeka"] },
  { code: "KY", name: "Kentucky", cities: ["Louisville", "Lexington", "Bowling Green"] },
  { code: "LA", name: "Louisiana", cities: ["New Orleans", "Baton Rouge", "Shreveport", "Lafayette"] },
  { code: "ME", name: "Maine", cities: ["Portland", "Bangor", "Augusta"] },
  { code: "MD", name: "Maryland", cities: ["Baltimore", "Bethesda", "Rockville", "Silver Spring", "Annapolis"] },
  { code: "MA", name: "Massachusetts", cities: ["Boston", "Worcester", "Cambridge", "Springfield", "Lowell"] },
  { code: "MI", name: "Michigan", cities: ["Detroit", "Ann Arbor", "Grand Rapids", "Lansing", "Kalamazoo"] },
  { code: "MN", name: "Minnesota", cities: ["Minneapolis", "Saint Paul", "Rochester", "Duluth"] },
  { code: "MS", name: "Mississippi", cities: ["Jackson", "Gulfport", "Hattiesburg"] },
  { code: "MO", name: "Missouri", cities: ["Kansas City", "St. Louis", "Springfield", "Columbia"] },
  { code: "MT", name: "Montana", cities: ["Billings", "Missoula", "Bozeman", "Great Falls"] },
  { code: "NE", name: "Nebraska", cities: ["Omaha", "Lincoln"] },
  { code: "NV", name: "Nevada", cities: ["Las Vegas", "Reno", "Henderson"] },
  { code: "NH", name: "New Hampshire", cities: ["Manchester", "Nashua", "Concord", "Lebanon"] },
  { code: "NJ", name: "New Jersey", cities: ["Newark", "Jersey City", "New Brunswick", "Hackensack", "Princeton"] },
  { code: "NM", name: "New Mexico", cities: ["Albuquerque", "Santa Fe", "Las Cruces"] },
  { code: "NY", name: "New York", cities: ["New York", "Buffalo", "Rochester", "Albany", "Syracuse", "Bronx", "Brooklyn"] },
  { code: "NC", name: "North Carolina", cities: ["Charlotte", "Raleigh", "Durham", "Chapel Hill", "Winston-Salem", "Greensboro"] },
  { code: "ND", name: "North Dakota", cities: ["Fargo", "Bismarck", "Grand Forks"] },
  { code: "OH", name: "Ohio", cities: ["Columbus", "Cleveland", "Cincinnati", "Toledo", "Akron", "Dayton"] },
  { code: "OK", name: "Oklahoma", cities: ["Oklahoma City", "Tulsa", "Norman"] },
  { code: "OR", name: "Oregon", cities: ["Portland", "Eugene", "Salem", "Bend"] },
  { code: "PA", name: "Pennsylvania", cities: ["Philadelphia", "Pittsburgh", "Allentown", "Hershey", "Harrisburg"] },
  { code: "RI", name: "Rhode Island", cities: ["Providence", "Warwick", "Cranston"] },
  { code: "SC", name: "South Carolina", cities: ["Charleston", "Columbia", "Greenville"] },
  { code: "SD", name: "South Dakota", cities: ["Sioux Falls", "Rapid City"] },
  { code: "TN", name: "Tennessee", cities: ["Nashville", "Memphis", "Knoxville", "Chattanooga"] },
  { code: "TX", name: "Texas", cities: ["Houston", "Dallas", "Austin", "San Antonio", "Fort Worth", "El Paso", "Galveston"] },
  { code: "UT", name: "Utah", cities: ["Salt Lake City", "Provo", "Ogden"] },
  { code: "VT", name: "Vermont", cities: ["Burlington", "Montpelier"] },
  { code: "VA", name: "Virginia", cities: ["Richmond", "Virginia Beach", "Norfolk", "Charlottesville", "Arlington"] },
  { code: "WA", name: "Washington", cities: ["Seattle", "Spokane", "Tacoma", "Bellevue", "Kirkland"] },
  { code: "WV", name: "West Virginia", cities: ["Charleston", "Morgantown", "Huntington"] },
  { code: "WI", name: "Wisconsin", cities: ["Milwaukee", "Madison", "Green Bay"] },
  { code: "WY", name: "Wyoming", cities: ["Cheyenne", "Casper", "Laramie"] },
];

/** Resolves a free-text state ("CA", "california", "California") to its 2-letter code, if known. */
export function toStateCode(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  return US_STATES.find((s) => s.code.toLowerCase() === v || s.name.toLowerCase() === v)?.code;
}
