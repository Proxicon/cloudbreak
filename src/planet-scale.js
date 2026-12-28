// Circuit times at 185 m/s. IDs 0–6 are warp destinations. The Moon is
// reached from Home by flight and shares the same physical scale everywhere.
export const circuits=Object.freeze([30,20,35,15,25,40,45,7.5])
export const radii=circuits.map(minutes=>minutes*60*185/(2*Math.PI))
