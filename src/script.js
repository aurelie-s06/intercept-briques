import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { init, run } from './lib/three-init'

const {scene, camera} = init(true);

/**
 * Réglages
 */
const SHIP_X = -9     // l'ennemi, à gauche
const PLAYER_X = 3    // le joueur, au centre
const TREASURE_X = 9  // le trésor, à droite
const LIMIT = 4       // le joueur va de -4 à 4
const PLAYER_SPEED = 8
const START_X = SHIP_X + 2 // les cibles apparaissent devant le navire
const TARGET_COUNT = 3
const TARGET_GAP = 9  // distance minimum entre deux cibles

/**
 * Décor
 */
camera.fov = 50
camera.updateProjectionMatrix()
camera.position.set(0, 8, 17)
camera.lookAt(0, 1, 0)

scene.add(new THREE.HemisphereLight(0xffffff, 0x3f7c99, 2))
const sun = new THREE.DirectionalLight(0xffffff, 3)
sun.position.set(-5, 10, 8)
scene.add(sun)

const background = new THREE.TextureLoader().load('/images/fond-mer.jpg')
background.colorSpace = THREE.SRGBColorSpace
scene.background = background

const addShape = (geometry, color, x, y)=>{
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }))
    mesh.position.set(x, y, 0)
    scene.add(mesh)
    return mesh
}
const sea = addShape(new THREE.PlaneGeometry(1000, 1000), 0x2b86b8, 0, 0)
sea.rotation.x = -Math.PI / 2
addShape(new THREE.CylinderGeometry(4, 5, 0.8, 24), 0xf0c98a, TREASURE_X + 1, 0.2) // île
addShape(new THREE.BoxGeometry(2, 0.4, LIMIT * 2 + 2), 0xa9642f, PLAYER_X, 0.2)     // ponton

/**
 * Modèles 3D
 */
const loader = new GLTFLoader()
const load = async (file, scale, x, y)=>{
    const { scene: model, animations } = await loader.loadAsync(`/models/pirate/${file}.glb`)
    model.scale.multiplyScalar(scale)
    model.position.set(x, y, 0)
    model.animations = animations
    return model
}

const [ship, pirate, treasure, cannonBall] = await Promise.all([
    load('ship-pirate-medium', 0.8, SHIP_X, -0.5),
    load('low_poly_pirate_rigged_model', 1, 0, 0),
    load('chest', 1.5, TREASURE_X, 0.8),
    load('cannon-ball', 1.6, 0, 0)
])
treasure.rotation.y = -Math.PI / 2

const mixer = new THREE.AnimationMixer(pirate)
mixer.clipAction(pirate.animations[0]).play()
mixer.update(0)

// L'animation change la taille du pirate : on le mesure, puis on le ramène à 2.5 de haut, pieds au sol
const box = new THREE.Box3().setFromObject(pirate, true)
const center = box.getCenter(new THREE.Vector3())
const scale = 2.5 / (box.max.y - box.min.y)
pirate.scale.multiplyScalar(scale)
pirate.position.set(-center.x, -box.min.y, -center.z).multiplyScalar(scale)

const player = new THREE.Group()
player.add(pirate)
player.position.set(PLAYER_X, 0.4, 0)
scene.add(ship, player, treasure)

/**
 * Sons
 */
const music = new Audio('/audio/musique.m4a')
music.loop = true
music.volume = 0.3
const catchSound = new Audio('/audio/interception.m4a')
const hitSound = new Audio('/audio/choc.m4a')
hitSound.volume = 0.4

const play = (sound)=>{
    sound.currentTime = 0
    sound.play()
}

/**
 * Règles du jeu
 */
const hud = document.querySelector('.hud')
const button = document.querySelector('.play')

let playing = false
let score, lives, speed
const targets = []

const updateHud = ()=>{
    hud.textContent = `Score : ${score} | Vies : ${lives}`
}

const start = ()=>{
    score = 0
    lives = 3
    speed = 7
    targets.forEach((target)=>{ target.position.x = Infinity })
    targets.forEach(respawnTarget)
    playing = true
    button.hidden = true
    updateHud()
    play(music)
}

const gameOver = ()=>{
    playing = false
    button.textContent = 'Perdu ! Rejouer'
    button.hidden = false
    music.pause()
}

/**
 * Cibles
 */

// Génère une cible : un boulet de canon, caché en attendant son départ
const createTarget = ()=>{
    const target = cannonBall.clone()
    target.visible = false
    scene.add(target)
    targets.push(target)
}

// Respawn : la même cible repart de la gauche, derrière les autres et à une position au hasard
const respawnTarget = (target)=>{
    const others = targets.filter((other)=> other !== target).map((other)=> other.position.x - TARGET_GAP)
    target.position.set(
        Math.min(START_X, ...others),
        1.5,
        THREE.MathUtils.randFloatSpread(LIMIT * 2)
    )
    speed = Math.min(speed + 0.1, 10)
}

// Anime les cibles : elles avancent vers la droite
const animateTargets = (delta)=>{
    for(const target of targets){
        target.position.x += speed * delta
        target.visible = target.position.x >= START_X

        const caught = Math.abs(target.position.x - PLAYER_X) < 0.6
            && Math.abs(target.position.z - player.position.z) < 1.2
        const missed = target.position.x > TREASURE_X
        if(!caught && !missed) continue

        if(caught) score++
        else lives--
        play(caught ? catchSound : hitSound)
        updateHud()
        respawnTarget(target)
        if(lives === 0) return gameOver()
    }
}

for(let i = 0; i < TARGET_COUNT; i++) createTarget()

/**
 * Commandes : flèches haut et bas
 */
const keys = {}
window.addEventListener('keydown', (e)=>{ keys[e.key] = true })
window.addEventListener('keyup', (e)=>{ keys[e.key] = false })
window.addEventListener('blur', ()=>{ keys.ArrowUp = keys.ArrowDown = false })

button.addEventListener('click', start)
button.textContent = 'Jouer'
button.disabled = false

/**
 * Animation loop
 */
const animation = (frame)=>{
    const delta = Math.min(frame, 0.05)
    const direction = playing ? (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0) : 0

    player.position.z = THREE.MathUtils.clamp(player.position.z + direction * PLAYER_SPEED * delta, -LIMIT, LIMIT)
    player.rotation.y = direction === 0 ? -Math.PI / 2 : direction > 0 ? 0 : Math.PI
    if(direction !== 0) mixer.update(delta)

    if(playing) animateTargets(delta)
}

run(animation);
