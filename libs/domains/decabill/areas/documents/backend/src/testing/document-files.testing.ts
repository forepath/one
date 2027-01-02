/**
 * Hashes of signed documents and their evidence, recorded before this code moved here. They only change when the look
 * of a document is changed on purpose: what people have signed must always come out the same.
 */
export const RECORDED_FILES = {
  de: {
    content: '4ceb5db2bafbb93240cb4142f6d7413a1772bf1592362a292b91eef30800aafe',
    fieldAreas: {
      place: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.133922,
        },
      ],
      sig_sig_client: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.181378,
        },
      ],
      sig_sig_contractor: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.228834,
        },
      ],
    },
    final: '69c4635d61c2a9c79eba1a608ff2c7bbf416dcfd9b2a911494a5b006977b241d',
    html: [
      '14c88d62f4f7052cc7c3bc3b04924d860e5aa5014e94a8102dea4eacf920d802',
      '60839ff676f0c12cdd295cf3894b80aa141de4cdff454e916062c06722d2f682',
    ],
    protocol: '6fb332529630f25f96d69ed8294b0e783aca55a2a051fe389c6128cffd8e50bd',
    stamped: '65bf7d75c3151b2a528ff9ca8bb51c8f0625857e832552f98f646dc1ad12c17b',
  },
  en: {
    content: '1e09c9aa9a0f8ed4ceedc1c13a3c42301c7a398fd2e209b537e6b9d619618e3c',
    fieldAreas: {
      place: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.133922,
        },
      ],
      sig_sig_client: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.181378,
        },
      ],
      sig_sig_contractor: [
        {
          h: 0.035592,
          page: 1,
          w: 0.285273,
          x: 0.057055,
          y: 0.228834,
        },
      ],
    },
    final: '04fd63d29e83d020880edd1d952d92ac020db55d917302b9042aa4bbbeea1467',
    html: [
      'c55214402f5c51ab3a8dd08543bdf435e7ad552a147594efccc98938881bccb9',
      'd3d9bdf694568c401b775b7c9bd604ea8ad57e8603e4d977cf653f0e3b4f0196',
    ],
    protocol: 'fc4022b92d98f18443c6c17b60c1ed243565e0cf019be4ecb58486d1be19a950',
    stamped: 'd4f0bf02aa0c997442d56a82238908dda63938e18adb7b416f04847e9a3d750f',
  },
};

export const RECORDED_EVIDENCE = {
  consent: 'ed3bb7dddc4485ed',
  hash: '902adb40385d24012654640da70d7abdb5d20cb3a40df69a7ffdf64ddc5ca2e3',
  paper: '56a94733fd1ddc66b8da7a2bf84cd0840316845411c7f4470d36def2b19c55ef',
  payload:
    '{"contentSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","documentId":"doc-1","fields":{"a":"1","place":"Zürich","sig_sig_client":"signed"},"initialsImageSha256":null,"method":"electronic","paperScanSha256":null,"partyId":"party-1","signatureImageSha256":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd","signedAt":"2026-12-19T13:05:00.000Z","v":1}',
};
