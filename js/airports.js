// Built-in airport list: CODE|City|lat|lon
// Anything not here can be added in the app (Crew → Airports) and syncs to the database.
const RAW = `
DEN|Denver|39.8561|-104.6737
COS|Colorado Springs|38.8058|-104.7008
GJT|Grand Junction|39.1224|-108.5267
ASE|Aspen|39.2232|-106.8688
EGE|Vail/Eagle|39.6426|-106.9177
HDN|Steamboat/Hayden|40.4812|-107.2177
DRO|Durango|37.1515|-107.7538
MTJ|Montrose|38.5098|-107.8942
ATL|Atlanta|33.6407|-84.4277
LAX|Los Angeles|33.9416|-118.4085
ORD|Chicago O'Hare|41.9742|-87.9073
MDW|Chicago Midway|41.7868|-87.7522
DFW|Dallas/Fort Worth|32.8998|-97.0403
DAL|Dallas Love|32.8471|-96.8518
JFK|New York JFK|40.6413|-73.7781
LGA|New York LaGuardia|40.7769|-73.8740
EWR|Newark|40.6895|-74.1745
SFO|San Francisco|37.6213|-122.3790
OAK|Oakland|37.7126|-122.2197
SJC|San Jose|37.3639|-121.9289
SEA|Seattle|47.4502|-122.3088
LAS|Las Vegas|36.0840|-115.1537
MCO|Orlando|28.4312|-81.3081
MIA|Miami|25.7959|-80.2870
FLL|Fort Lauderdale|26.0742|-80.1506
TPA|Tampa|27.9755|-82.5332
CLT|Charlotte|35.2144|-80.9473
PHX|Phoenix|33.4352|-112.0101
TUS|Tucson|32.1161|-110.9410
IAH|Houston Bush|29.9902|-95.3368
HOU|Houston Hobby|29.6454|-95.2789
BOS|Boston|42.3656|-71.0096
MSP|Minneapolis|44.8848|-93.2223
DTW|Detroit|42.2162|-83.3554
PHL|Philadelphia|39.8744|-75.2424
BWI|Baltimore|39.1774|-76.6684
DCA|Washington National|38.8512|-77.0402
IAD|Washington Dulles|38.9531|-77.4565
SLC|Salt Lake City|40.7899|-111.9791
SAN|San Diego|32.7338|-117.1933
SNA|Orange County|33.6762|-117.8675
BUR|Burbank|34.2007|-118.3587
LGB|Long Beach|33.8177|-118.1516
PSP|Palm Springs|33.8303|-116.5067
SMF|Sacramento|38.6954|-121.5908
PDX|Portland OR|45.5898|-122.5951
BOI|Boise|43.5644|-116.2228
ABQ|Albuquerque|35.0402|-106.6090
SAF|Santa Fe|35.6171|-106.0894
AUS|Austin|30.1975|-97.6664
SAT|San Antonio|29.5337|-98.4698
MSY|New Orleans|29.9934|-90.2580
BNA|Nashville|36.1263|-86.6774
MEM|Memphis|35.0421|-89.9792
STL|St. Louis|38.7487|-90.3700
MCI|Kansas City|39.2976|-94.7139
OMA|Omaha|41.3032|-95.8941
OKC|Oklahoma City|35.3931|-97.6007
TUL|Tulsa|36.1984|-95.8881
IND|Indianapolis|39.7173|-86.2944
CMH|Columbus|39.9980|-82.8919
CLE|Cleveland|41.4058|-81.8539
CVG|Cincinnati|39.0489|-84.6678
PIT|Pittsburgh|40.4915|-80.2329
MKE|Milwaukee|42.9472|-87.8966
RDU|Raleigh-Durham|35.8801|-78.7880
RSW|Fort Myers|26.5362|-81.7552
JAX|Jacksonville|30.4941|-81.6879
SRQ|Sarasota|27.3954|-82.5544
PBI|West Palm Beach|26.6832|-80.0956
SAV|Savannah|32.1276|-81.2021
CHS|Charleston|32.8986|-80.0405
BZN|Bozeman|45.7775|-111.1530
JAC|Jackson Hole|43.6073|-110.7377
MSO|Missoula|46.9163|-114.0906
FCA|Glacier/Kalispell|48.3105|-114.2560
BIL|Billings|45.8077|-108.5428
RAP|Rapid City|44.0453|-103.0574
SUN|Sun Valley|43.5044|-114.2962
ANC|Anchorage|61.1743|-149.9963
HNL|Honolulu|21.3245|-157.9251
OGG|Maui|20.8986|-156.4305
KOA|Kona|19.7388|-156.0456
LIH|Kauai|21.9760|-159.3389
YYZ|Toronto|43.6777|-79.6248
YVR|Vancouver|49.1967|-123.1815
YYC|Calgary|51.1215|-114.0076
YUL|Montreal|45.4706|-73.7408
CUN|Cancún|21.0365|-86.8771
SJD|Los Cabos|23.1518|-109.7215
PVR|Puerto Vallarta|20.6801|-105.2541
MEX|Mexico City|19.4363|-99.0721
GDL|Guadalajara|20.5218|-103.3112
LIR|Liberia CR|10.5933|-85.5444
SJO|San José CR|9.9939|-84.2088
PTY|Panama City|9.0714|-79.3835
SJU|San Juan|18.4394|-66.0018
NAS|Nassau|25.0390|-77.4662
MBJ|Montego Bay|18.5037|-77.9134
PUJ|Punta Cana|18.5674|-68.3634
AUA|Aruba|12.5014|-70.0152
STT|St. Thomas|18.3373|-64.9734
LHR|London Heathrow|51.4700|-0.4543
LGW|London Gatwick|51.1537|-0.1821
CDG|Paris|49.0097|2.5479
AMS|Amsterdam|52.3105|4.7683
FRA|Frankfurt|50.0379|8.5622
MUC|Munich|48.3537|11.7750
ZRH|Zurich|47.4582|8.5555
FCO|Rome|41.8003|12.2389
MXP|Milan|45.6306|8.7281
MAD|Madrid|40.4983|-3.5676
BCN|Barcelona|41.2974|2.0833
LIS|Lisbon|38.7742|-9.1342
DUB|Dublin|53.4264|-6.2499
KEF|Reykjavík|63.9850|-22.6056
CPH|Copenhagen|55.6180|12.6508
ATH|Athens|37.9364|23.9445
IST|Istanbul|41.2753|28.7519
DXB|Dubai|25.2532|55.3657
DOH|Doha|25.2731|51.6081
NRT|Tokyo Narita|35.7720|140.3929
HND|Tokyo Haneda|35.5494|139.7798
ICN|Seoul|37.4602|126.4407
HKG|Hong Kong|22.3080|113.9185
SIN|Singapore|1.3644|103.9915
SYD|Sydney|-33.9399|151.1753
AKL|Auckland|-37.0082|174.7850
`;

export const AIRPORTS = Object.fromEntries(
  RAW.trim().split('\n').map((l) => {
    const [code, city, lat, lon] = l.split('|');
    return [code, { code, city, lat: +lat, lon: +lon }];
  })
);
