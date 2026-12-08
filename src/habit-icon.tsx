import { Bike, BookOpen, Dumbbell, Footprints, GlassWater, Headphones, Leaf, Moon, Mountain, PenLine, Smartphone, Target } from 'lucide-react'
import type { Goal, Habit } from './domain'

const icons = [
  { words: /\b(read|reading|books?|audiobooks?)\b/i, Icon: BookOpen },
  { words: /\b(cycling|cycle|biking|bike|bicycle)\b/i, Icon: Bike },
  { words: /\b(hik(?:e|es|ing)|trek(?:king)?|mountains?)\b/i, Icon: Mountain },
  { words: /\b(walk(?:ing)?|run(?:ning)?|jog(?:ging)?|steps)\b/i, Icon: Footprints },
  { words: /\b(workouts?|gym|lifting|weights?|strength|push[- ]?ups?)\b/i, Icon: Dumbbell },
  { words: /\b(water|hydrat(?:e|ion))\b/i, Icon: GlassWater },
  { words: /\b(sleep|bedtime|naps?)\b/i, Icon: Moon },
  { words: /\b(journals?|journaling|writ(?:e|ing))\b/i, Icon: PenLine },
  { words: /\b(music|piano|guitar|drums?)\b/i, Icon: Headphones },
  { words: /\b(scroll(?:ing)?|screen time|social media)\b/i, Icon: Smartphone },
]

export function HabitIcon({ habit, mode }: { habit: Habit; mode: Goal['mode'] }) {
  const basketball = /\b(basketball|hoops|free throws?)\b/i.test(habit.name)
  const Icon = icons.find(item => item.words.test(habit.name))?.Icon ?? (mode === 'build' ? Leaf : Target)
  return <span className={'habit-icon ' + habit.color} aria-hidden="true">
    {basketball ? <span className="habit-emoji">🏀</span> : <Icon size={21}/>}
  </span>
}
