import {useEffect,useRef,useState} from 'react';
import './MenuBar.css';
export default function MenuBar({menus}){
 const [open,setOpen]=useState('');const root=useRef(null);
 useEffect(()=>{const close=e=>{if(!root.current?.contains(e.target))setOpen('');};const key=e=>{if(e.key==='Escape')setOpen('');};document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);};},[]);
 return <nav className="lab-menubar" aria-label="Editor commands" ref={root}>{Object.entries(menus).map(([name,items])=><div className="lab-menu-group" key={name}><button type="button" className="lab-menu-trigger" aria-expanded={open===name} onClick={()=>setOpen(o=>o===name?'':name)}>{name}</button>{open===name&&<div className="lab-dropdown">{items.map((item,i)=>item===null?<hr key={i}/>:<button key={item.label} type="button" disabled={item.disabled} onClick={()=>{setOpen('');item.action();}}><span>{item.checked===undefined?'':item.checked?'✓':'○'}</span><span>{item.label}</span><kbd>{item.shortcut||''}</kbd></button>)}</div>}</div>)}</nav>;
}
