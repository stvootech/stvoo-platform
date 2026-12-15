export function compareUiVersions(left,right){
  const parse=value=>{
    if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value))throw Error('Invalid shared UI version');
    const parts=value.split('.').map(Number);
    if(parts.some(part=>!Number.isSafeInteger(part)))throw Error('Shared UI version exceeds safe range');
    return parts;
  };
  const a=parse(left),b=parse(right);
  for(let index=0;index<3;index++)if(a[index]!==b[index])return a[index]>b[index]?1:-1;
  return 0;
}
export function planUiRelease({packageVersion,releaseVersion,sourceMatchesRelease,archiveExists}){
  const comparison=compareUiVersions(packageVersion,releaseVersion);
  if(comparison<0)throw Error('Shared UI release rollback refused');
  if(sourceMatchesRelease){
    if(comparison!==0)throw Error('Shared UI source/version mismatch');
    return {version:releaseVersion,changed:false};
  }
  let version=packageVersion;
  if(comparison===0){
    const parts=packageVersion.split('.').map(Number);
    if(parts[2]===Number.MAX_SAFE_INTEGER)throw Error('Shared UI patch version exceeds safe range');
    version=[parts[0],parts[1],parts[2]+1].join('.');
  }
  if(archiveExists(version))throw Error('Shared UI version already has an immutable archive; choose a new version');
  return {version,changed:true};
}
