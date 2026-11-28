import { sample } from './rules.mjs?v=6';

export const duoPuzzles=[
  {
    n:10,name:'双人标准题',start:[1,1],otherStart:[7,1],end:[4,6],
    arrows:['RDUDURRLUL','LURDRUULDD','UUDRULRUUU','UURLLRLDRU','UULLDRRUDR',
      'DRLURUDDLU','LLDRDURURU','DRULULLULU','RDRLLRRDDU','DURLRUDLDR'].map(row=>[...row]),
    dots:[[3,10],[7,5],[10,8],[4,9],[9,10],[3,7],[10,9],[1,10],[10,0],[1,2],[2,10],[1,1],
      [8,1],[7,9],[7,3],[6,0],[7,0],[4,1],[8,6],[10,1],[9,3],[5,5],[5,10],[6,1],
      [10,2],[2,5],[7,4],[7,10],[1,3],[2,9],[0,5],[8,3],[3,2],[9,8],[4,3],[1,9]],
    route:['D','L','D','L','D','diagonal','L','horizontal','R','D','D','D','D','diagonal','D','vertical','R','D','R','D']
  },
  {
    ...sample(),name:'双人样题',otherStart:[5,1],end:[3,3],
    route:['D','L','D','L','R','horizontal','D','horizontal','R','D']
  },
  {
    n:6,name:'双人进阶',start:[1,1],otherStart:[5,1],end:[3,3],
    arrows:['LLRLDU','RURLDR','LUUDUR','DULLUL','RRDUUL','DDDDUR'].map(row=>[...row]),
    dots:[[2,1],[2,2],[1,2],[3,5],[2,6],[0,1],[4,6],[1,4],[2,3],[5,4],[1,6],[0,2],
      [0,5],[5,2],[0,4],[6,2],[4,3],[4,1],[6,3],[0,6],[1,3],[6,6],[1,5],[5,3]],
    route:['U','L','D','L','R','diagonal','D','vertical','R','L','D','D','D','R']
  }
];
