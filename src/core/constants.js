// Dimensi dunia (64 x 64, tinggi maks 24 -> ruang gua bawah tanah + permukaan + langit)
export const WORLD_SIZE_X = 64;
export const WORLD_SIZE_Z = 64;
export const WORLD_HEIGHT = 24;
export const SEA_LEVEL = 8;

// Ukuran chunk
export const CHUNK_SIZE = 16;

// Jarak maksimum raycasting blok
export const MAX_REACH = 6.0;

// Dimensi dan fisika pemain
export const PLAYER_WIDTH = 0.6;
export const PLAYER_HALF_WIDTH = PLAYER_WIDTH / 2;
export const PLAYER_HEIGHT = 1.75;
export const PLAYER_EYE_HEIGHT = 1.55;
export const MOVE_SPEED = 5.5;
export const FLY_SPEED = 7.5;
export const FLY_VERTICAL_SPEED = 5.5;
export const SWIM_SPEED = 3.8;
export const SWIM_UP_SPEED = 4.2;
export const WATER_GRAVITY = 6.0;
export const WATER_MAX_FALL = -2.4;
export const JUMP_VELOCITY = 8.2;
export const GRAVITY = 22.0;
export const MAX_DT = 0.05;
export const DOUBLE_TAP_SPACE_MS = 280;

// Sensitivitas kamera & deteksi klik vs drag
export const MOUSE_SENSITIVITY = 0.0024;
export const DRAG_SENSITIVITY = 0.0045;
export const TOUCH_LOOK_SENSITIVITY = 0.0055;
export const DRAG_THRESHOLD_PX = 6;

// Kunci penyimpanan lokal
export const WORLD_STORAGE_KEY = 'mini-voxel-game:world-v4';
export const AUDIO_MUTED_KEY = 'mini-voxel-game:muted';
