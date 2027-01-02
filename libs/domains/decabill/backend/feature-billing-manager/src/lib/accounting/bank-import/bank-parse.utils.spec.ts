import { BankStatementParseError } from './bank-import.types';
import { decodeText, parseBankXml } from './bank-parse.utils';

describe('parseBankXml', () => {
  it('reads an XML statement', () => {
    expect(parseBankXml('<Document><Stmt/></Document>').children.map(({ name }) => name)).toEqual(['Stmt']);
  });

  it('reports a broken one like every other unreadable statement', () => {
    const read = () => parseBankXml('<Document>\n<Stmt></Document>');

    expect(read).toThrow(BankStatementParseError);
    expect(read).toThrow('line 2');
  });
});

describe('decodeText', () => {
  it('finds out the encoding', () => {
    expect(decodeText(Buffer.from('Müller'))).toEqual({ text: 'Müller', encoding: 'utf-8' });
    expect(decodeText(Buffer.from('Müller', 'latin1'))).toEqual({ text: 'Müller', encoding: 'windows-1252' });
    expect(() => decodeText(Buffer.from([0x41, 0]))).toThrow(BankStatementParseError);
  });
});
