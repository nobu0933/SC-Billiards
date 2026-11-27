/* Transparent WebGL sphere layer. Physics continues to use table coordinates. */
(function(root){
  const vertexSource = `
    attribute vec2 position;
    uniform vec2 center;
    uniform float radius;
    varying vec2 surface;
    void main(){
      surface = position;
      vec2 point = center + position * radius;
      gl_Position = vec4(point.x / 540.0 - 1.0, 1.0 - point.y / 360.0, 0.0, 1.0);
    }
  `;
  const fragmentSource = `
    precision highp float;
    varying vec2 surface;
    uniform vec4 orientation;
    uniform vec3 baseColor;
    uniform vec3 otherColor;
    uniform float ballId;
    uniform float otherId;
    uniform float cooper;
    uniform float hole;
    uniform float opacity;
    uniform float edgeWidth;
    uniform sampler2D numbers;
    void main(){
      float distanceFromCenter = length(surface);
      float coverage = 1.0 - smoothstep(1.0-edgeWidth, 1.0+edgeWidth, distanceFromCenter);
      if(coverage <= 0.0) discard;
      vec3 normal = vec3(surface, sqrt(max(0.0, 1.0-dot(surface,surface))));
      // Inverse quaternion rotation from screen/world to ball-local coordinates.
      vec3 twiceCross = 2.0 * cross(orientation.yzw, normal);
      vec3 local = normal - orientation.x * twiceCross + cross(orientation.yzw, twiceCross);
      vec3 color = cooper > 0.5 && local.x >= 0.0 ? otherColor : baseColor;
      float stripeId = cooper > 0.5 && local.x >= 0.0 ? otherId : ballId;
      float visibleId = cooper > 0.5 && local.z < 0.0 ? otherId : ballId;
      if(stripeId > 8.5){
        float stripeEdge = smoothstep(0.5-edgeWidth, 0.5+edgeWidth, abs(local.y));
        color = mix(color, vec3(1.0), stripeEdge);
      }
      if(visibleId > 0.5){
        float numberPatch = smoothstep(0.86-edgeWidth, 0.86+edgeWidth, abs(local.z));
        color = mix(color, vec3(1.0), numberPatch);
        vec2 stamp = vec2(local.x * sign(local.z), local.y) / 1.06 + 0.5;
        if(numberPatch > 0.0 && all(greaterThanEqual(stamp,vec2(0.0))) &&
           all(lessThanEqual(stamp,vec2(1.0)))){
          vec2 tile = vec2(mod(visibleId,4.0),floor(visibleId/4.0));
          // Half-texel inset prevents sampling a neighbouring number.
          vec2 uv = (tile + clamp(stamp,vec2(0.5/256.0),vec2(255.5/256.0))) / 4.0;
          vec4 ink = texture2D(numbers,uv);
          color = mix(color,ink.rgb,ink.a*numberPatch);
        }
      }
      // A flat lower rim matches the supplied artwork.
      if(normal.y > 0.7 && normal.z < 0.65) color *= 0.72;
      if(hole > 0.5) color = vec3(1.0) - color;
      gl_FragColor = vec4(color*coverage*opacity,coverage*opacity);
    }
  `;
  class PoolBallRenderer {
    constructor(canvas,stamps,colors,onError){
      this.canvas=canvas;
      this.stamps=stamps;
      this.colors=colors.map(hex=>[
        parseInt(hex.slice(1,3),16)/255,
        parseInt(hex.slice(3,5),16)/255,
        parseInt(hex.slice(5,7),16)/255
      ]);
      this.onError=onError;
      this.gl=canvas.getContext('webgl',{
        alpha:true,antialias:false,depth:false,stencil:false,
        premultipliedAlpha:true,powerPreference:'high-performance'
      });
      if(!this.gl)throw new Error('WebGL is unavailable.');
      this.lost=false;
      canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        this.lost=true;
        this.onError('WebGL context lost. Waiting for recovery.');
      });
      canvas.addEventListener('webglcontextrestored',()=>{
        try{
          this.initialize();
          this.lost=false;
          this.onError('');
        }catch(error){this.onError(error.message);}
      });
      this.initialize();
    }
    shader(type,source){
      const gl=this.gl,shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
        const message=gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(message);
      }
      return shader;
    }
    initialize(){
      const gl=this.gl;
      const vertex=this.shader(gl.VERTEX_SHADER,vertexSource);
      const fragment=this.shader(gl.FRAGMENT_SHADER,fragmentSource);
      this.program=gl.createProgram();
      gl.attachShader(this.program,vertex);
      gl.attachShader(this.program,fragment);
      gl.linkProgram(this.program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(this.program));
      gl.useProgram(this.program);
      this.uniforms={};
      for(const name of ['center','radius','orientation','baseColor','otherColor','ballId','otherId','cooper','hole','opacity','edgeWidth','numbers'])
        this.uniforms[name]=gl.getUniformLocation(this.program,name);
      const buffer=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([
        -1.2,-1.2,1.2,-1.2,-1.2,1.2,-1.2,1.2,1.2,-1.2,1.2,1.2
      ]),gl.STATIC_DRAW);
      const position=gl.getAttribLocation(this.program,'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
      const atlas=document.createElement('canvas');
      atlas.width=atlas.height=1024;
      const context=atlas.getContext('2d');
      for(let id=1;id<=15;id++){
        if(this.stamps[id])context.drawImage(this.stamps[id],id%4*256,Math.floor(id/4)*256,256,256);
      }
      this.texture=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.uniform1i(this.uniforms.numbers,0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0,0,0,0);
    }
    resize(density){
      const gl=this.gl;
      const maximum=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      const ratio=Math.min(density,maximum[0]/1080,maximum[1]/720);
      this.canvas.width=Math.ceil(1080*ratio);
      this.canvas.height=Math.ceil(720*ratio);
    }
    draw(balls,radius){
      if(this.lost)return;
      const gl=this.gl,u=this.uniforms;
      gl.viewport(0,0,this.canvas.width,this.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.uniform1f(u.edgeWidth,0.75/(radius*this.canvas.width/1080));
      const now=Date.now();
      for(const ball of balls){
        const visual=ball.sunk?PoolPhysics.pocketVisual(ball,now):ball;
        if(!visual)continue;
        gl.uniform1f(u.radius,visual.radius??radius);
        gl.uniform1f(u.opacity,visual.opacity??1);
        gl.uniform2f(u.center,visual.x,visual.y);
        gl.uniform4f(u.orientation,...visual.q);
        const first=ball.ids?.[0]??ball.id,second=ball.ids?.[1]??first;
        gl.uniform3fv(u.baseColor,this.colors[first>8?first-8:first]);
        gl.uniform3fv(u.otherColor,this.colors[second>8?second-8:second]);
        gl.uniform1f(u.ballId,first);
        gl.uniform1f(u.otherId,second);
        gl.uniform1f(u.cooper,ball.kind==='cooper'?1:0);
        gl.uniform1f(u.hole,ball.kind==='hole'?1:0);
        gl.drawArrays(gl.TRIANGLES,0,6);
      }
    }
  }
  root.PoolBallRenderer=PoolBallRenderer;
})(globalThis);
