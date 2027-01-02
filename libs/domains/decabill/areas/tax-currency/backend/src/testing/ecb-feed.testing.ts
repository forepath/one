/** A feed with two good days and entries that do not count. */
export const ECB_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <gesmes:subject>Reference rates</gesmes:subject>
  <gesmes:Sender>
    <gesmes:name>European Central Bank</gesmes:name>
  </gesmes:Sender>
  <Cube>
    <Cube time="2026-03-06">
      <Cube currency="USD" rate="1.0800"/>
      <Cube currency="JPY" rate="161.52"/>
      <Cube currency="gbp" rate="0.8412"/>
      <Cube currency="XX1" rate="2.0"/>
      <Cube currency="CHF" rate="abc"/>
      <Cube currency="SEK" rate="0"/>
    </Cube>
    <Cube time="2026-03-05">
      <Cube currency="USD" rate="1.0750"/>
    </Cube>
    <Cube time="06.03.2026">
      <Cube currency="NOK" rate="11.5"/>
    </Cube>
  </Cube>
</gesmes:Envelope>`;
