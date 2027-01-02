import { UNCHECKED_SOURCE } from '../../constants/swarm-volume-reasons.constants';

import { foundData, uncheckedServers } from './found-data.utils';

describe('found-data.utils', () => {
  it('tells found data from servers that could not be searched', () => {
    const found = { itemId: 'a', serverName: 'A', source: 'docker:data', bytes: 1 };
    const silent = { itemId: 'b', serverName: 'B', source: UNCHECKED_SOURCE, bytes: null };

    expect(foundData([found, silent])).toEqual([found]);
    expect(uncheckedServers([found, silent])).toEqual([{ itemId: 'b', serverName: 'B' }]);
  });
});
